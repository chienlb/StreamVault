package downloader

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const (
	defaultChunkSize = 1024 * 1024 // 1 MiB
	maxRetries       = 5
	retryBaseDelay   = 500 * time.Millisecond
)

type Engine struct {
	client *http.Client
	mu     sync.Mutex
}

func NewEngine() *Engine {
	return &Engine{
		client: &http.Client{
			Timeout: 0,
			Transport: &http.Transport{
				Proxy:                 http.ProxyFromEnvironment,
				MaxIdleConns:          128,
				MaxIdleConnsPerHost:   32,
				MaxConnsPerHost:       32,
				IdleConnTimeout:       90 * time.Second,
				TLSHandshakeTimeout:   15 * time.Second,
				ExpectContinueTimeout: 1 * time.Second,
				ForceAttemptHTTP2:     true,
				DisableCompression:    true, // payloads are usually already compressed
			},
		},
	}
}

type ProgressFunc func(job Job)

// Download runs until complete, cancelled, or paused via ctx.
// On pause/cancel it leaves the .part file for resume.
func (e *Engine) Download(ctx context.Context, job *Job, onProgress ProgressFunc) error {
	if err := os.MkdirAll(filepath.Dir(job.SavePath), 0o755); err != nil {
		return err
	}
	if job.TempPath == "" {
		job.TempPath = job.SavePath + ".part"
	}

	var existing int64
	if st, err := os.Stat(job.TempPath); err == nil {
		existing = st.Size()
		job.Downloaded = existing
	}

	if err := ValidateDirectURL(job.URL); err != nil {
		return err
	}

	supportsRange, total, fileName, contentType, err := e.probe(ctx, job.URL)
	if err != nil {
		return err
	}
	if isHTMLContentType(contentType) {
		return fmt.Errorf("URL returned a web page (HTML), not a downloadable file — paste a direct file link (.mp4, .zip, .pdf, …) or a supported site page")
	}
	job.SupportsRange = supportsRange
	if total > 0 {
		job.TotalBytes = total
	}
	fileName = ensureExtension(fileName, contentType)
	if job.FileName == "" && fileName != "" {
		job.FileName = fileName
		job.SavePath = filepath.Join(filepath.Dir(job.SavePath), sanitizeFileName(fileName))
	}

	if !supportsRange && existing > 0 {
		_ = os.Remove(job.TempPath)
		existing = 0
		job.Downloaded = 0
	}

	if job.TotalBytes > 0 && existing >= job.TotalBytes {
		return e.finalize(job)
	}

	// Fresh multi-connection download for large Range-capable files (skip when resuming a .part)
	if existing == 0 && job.SupportsRange && job.TotalBytes >= multipartMinSize {
		if err := e.downloadMultipart(ctx, job, onProgress); err == nil {
			return e.finalize(job)
		} else if ctx.Err() != nil {
			return ctx.Err()
		}
		// Fall through to single-stream retry if multipart fails
		_ = os.Remove(job.TempPath)
		job.Downloaded = 0
	}

	var lastErr error
	for attempt := 0; attempt < maxRetries; attempt++ {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		lastErr = e.downloadAttempt(ctx, job, existing, onProgress)
		if lastErr == nil {
			return e.finalize(job)
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		// refresh existing size after partial write
		if st, err := os.Stat(job.TempPath); err == nil {
			existing = st.Size()
			job.Downloaded = existing
		}
		delay := retryBaseDelay * time.Duration(1<<attempt)
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(delay):
		}
	}
	return lastErr
}

func (e *Engine) probe(ctx context.Context, url string) (supportsRange bool, total int64, fileName, contentType string, err error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodHead, url, nil)
	if err != nil {
		return false, 0, "", "", err
	}
	req.Header.Set("User-Agent", "StreamVault/0.1")
	resp, err := e.client.Do(req)
	if err != nil {
		// Some servers reject HEAD — fall back to GET Range 0-0
		return e.probeGet(ctx, url)
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return e.probeGet(ctx, url)
	}
	total = resp.ContentLength
	supportsRange = strings.EqualFold(resp.Header.Get("Accept-Ranges"), "bytes")
	contentType = resp.Header.Get("Content-Type")
	fileName = filenameFromDisposition(resp.Header.Get("Content-Disposition"))
	if fileName == "" {
		fileName = filenameFromURL(url)
	}
	return supportsRange, total, fileName, contentType, nil
}

func (e *Engine) probeGet(ctx context.Context, url string) (bool, int64, string, string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return false, 0, "", "", err
	}
	req.Header.Set("User-Agent", "StreamVault/0.1")
	req.Header.Set("Range", "bytes=0-0")
	resp, err := e.client.Do(req)
	if err != nil {
		return false, 0, "", "", err
	}
	defer resp.Body.Close()
	contentType := resp.Header.Get("Content-Type")
	fileName := filenameFromDisposition(resp.Header.Get("Content-Disposition"))
	if fileName == "" {
		fileName = filenameFromURL(url)
	}
	if resp.StatusCode == http.StatusPartialContent {
		total := parseContentRangeTotal(resp.Header.Get("Content-Range"))
		return true, total, fileName, contentType, nil
	}
	if resp.StatusCode == http.StatusOK {
		return false, resp.ContentLength, fileName, contentType, nil
	}
	return false, 0, fileName, contentType, fmt.Errorf("probe failed: HTTP %d", resp.StatusCode)
}

func (e *Engine) downloadAttempt(ctx context.Context, job *Job, offset int64, onProgress ProgressFunc) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, job.URL, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "StreamVault/0.1")
	if offset > 0 && job.SupportsRange {
		req.Header.Set("Range", fmt.Sprintf("bytes=%d-", offset))
	}

	resp, err := e.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if offset > 0 && job.SupportsRange && resp.StatusCode != http.StatusPartialContent {
		return fmt.Errorf("server refused resume (HTTP %d)", resp.StatusCode)
	}
	if offset == 0 && resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusPartialContent {
		return fmt.Errorf("download failed: HTTP %d", resp.StatusCode)
	}
	if offset == 0 && isHTMLContentType(resp.Header.Get("Content-Type")) {
		return fmt.Errorf("URL returned a web page (HTML), not a downloadable file — paste a direct file link (.mp4, .zip, .pdf, …) or a supported site page")
	}
	if job.TotalBytes <= 0 {
		if resp.StatusCode == http.StatusPartialContent {
			job.TotalBytes = parseContentRangeTotal(resp.Header.Get("Content-Range"))
		} else if resp.ContentLength > 0 {
			job.TotalBytes = resp.ContentLength
		}
	}

	flag := os.O_CREATE | os.O_WRONLY
	if offset > 0 {
		flag |= os.O_APPEND
	} else {
		flag |= os.O_TRUNC
	}
	f, err := os.OpenFile(job.TempPath, flag, 0o644)
	if err != nil {
		return err
	}
	defer f.Close()

	buf := make([]byte, defaultChunkSize)
	job.Downloaded = offset
	job.Status = StatusRunning
	job.UpdatedAt = time.Now()

	var windowBytes int64
	windowStart := time.Now()
	lastEmit := time.Time{}

	emit := func(force bool) {
		now := time.Now()
		if !force && now.Sub(lastEmit) < 200*time.Millisecond {
			return
		}
		elapsed := now.Sub(windowStart).Seconds()
		if elapsed >= 0.5 {
			job.BytesPerSec = int64(float64(windowBytes) / elapsed)
			windowBytes = 0
			windowStart = now
		}
		if job.BytesPerSec > 0 && job.TotalBytes > job.Downloaded {
			remain := job.TotalBytes - job.Downloaded
			job.ETASeconds = remain / job.BytesPerSec
		} else {
			job.ETASeconds = 0
		}
		job.UpdatedAt = now
		lastEmit = now
		if onProgress != nil {
			onProgress(*job)
		}
	}

	for {
		n, readErr := resp.Body.Read(rateBuffer(ctx, buf))
		if n > 0 {
			if err := waitForBytes(ctx, n); err != nil {
				return err
			}
			if _, werr := f.Write(buf[:n]); werr != nil {
				return werr
			}
			job.Downloaded += int64(n)
			windowBytes += int64(n)
			emit(false)
		}
		if readErr == io.EOF {
			if job.TotalBytes > 0 && job.Downloaded < job.TotalBytes {
				emit(true)
				return io.ErrUnexpectedEOF
			}
			emit(true)
			return nil
		}
		if readErr != nil {
			if ctx.Err() != nil {
				emit(true)
				return ctx.Err()
			}
			emit(true)
			return readErr
		}
		if ctx.Err() != nil {
			emit(true)
			return ctx.Err()
		}
	}
}

func (e *Engine) finalize(job *Job) error {
	original := job.SavePath
	ext := filepath.Ext(original)
	stem := strings.TrimSuffix(original, ext)
	for suffix := 0; ; suffix++ {
		dest := original
		if suffix > 0 {
			dest = fmt.Sprintf("%s (%d)%s", stem, suffix, ext)
		}
		reservation, err := os.OpenFile(dest, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
		if os.IsExist(err) {
			continue
		}
		if err != nil {
			return err
		}
		if err = reservation.Close(); err == nil {
			err = os.Rename(job.TempPath, dest)
		}
		if err != nil {
			_ = os.Remove(dest)
			return err
		}
		job.SavePath = dest
		job.FileName = filepath.Base(dest)
		break
	}
	now := time.Now()
	job.Status = StatusCompleted
	job.CompletedAt = &now
	job.UpdatedAt = now
	job.BytesPerSec = 0
	job.ETASeconds = 0
	if job.TotalBytes <= 0 {
		job.TotalBytes = job.Downloaded
	}
	return nil
}

func filenameFromURL(raw string) string {
	clean := raw
	if i := strings.Index(clean, "?"); i >= 0 {
		clean = clean[:i]
	}
	base := filepath.Base(clean)
	if base == "." || base == "/" || base == "" {
		return fmt.Sprintf("download-%d.bin", time.Now().Unix())
	}
	return sanitizeFileName(base)
}

func sanitizeFileName(name string) string {
	name = strings.TrimSpace(name)
	replacer := strings.NewReplacer(
		`<`, "_", `>`, "_", `:`, "_", `"`, "_", `/`, "_", `\`, "_", `|`, "_", `?`, "_", `*`, "_",
	)
	name = replacer.Replace(name)
	if name == "" || name == "." || name == ".." {
		return fmt.Sprintf("download-%d.bin", time.Now().Unix())
	}
	return name
}

func filenameFromDisposition(h string) string {
	if h == "" {
		return ""
	}
	// simple filename= parsing
	lower := strings.ToLower(h)
	idx := strings.Index(lower, "filename=")
	if idx < 0 {
		return ""
	}
	val := strings.TrimSpace(h[idx+9:])
	val = strings.Trim(val, `"`)
	if i := strings.IndexAny(val, ";"); i >= 0 {
		val = val[:i]
	}
	return filepath.Base(val)
}

func parseContentRangeTotal(h string) int64 {
	// bytes 0-0/12345
	parts := strings.Split(h, "/")
	if len(parts) != 2 {
		return 0
	}
	var total int64
	_, _ = fmt.Sscanf(parts[1], "%d", &total)
	return total
}

func parseContentRange(h string) (start, end, total int64, ok bool) {
	var unit string
	if _, err := fmt.Sscanf(h, "%s %d-%d/%d", &unit, &start, &end, &total); err == nil {
		return start, end, total, unit == "bytes"
	}
	// Some servers use an asterisk for an unknown total.
	if _, err := fmt.Sscanf(h, "%s %d-%d/*", &unit, &start, &end); err == nil {
		return start, end, 0, unit == "bytes"
	}
	return 0, 0, 0, false
}
