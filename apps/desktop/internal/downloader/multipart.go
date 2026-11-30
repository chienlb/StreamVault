package downloader

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"os"
	"sync"
	"sync/atomic"
	"time"
)

const (
	multipartMinSize   = 1 * 1024 * 1024 // 1 MiB — any Range-capable file
	multipartMaxParts  = 16
	multipartChunkSize = 2 * 1024 * 1024 // 2 MiB read buffer per part
)

func multipartPartCount(total int64) int {
	switch {
	case total < 2*1024*1024:
		return 2
	case total < 16*1024*1024:
		return 4
	case total < 64*1024*1024:
		return 8
	case total < 256*1024*1024:
		return 12
	default:
		return multipartMaxParts
	}
}

// downloadMultipart splits a Range-capable file across parallel HTTP connections.
// Works for any binary (video, zip, pdf, iso, …) when the server supports Range.
func (e *Engine) downloadMultipart(ctx context.Context, job *Job, onProgress ProgressFunc) error {
	total := job.TotalBytes
	if total <= 0 || !job.SupportsRange {
		return fmt.Errorf("multipart not applicable")
	}

	partCount := multipartPartCount(total)
	partSize := total / int64(partCount)

	f, err := os.OpenFile(job.TempPath, os.O_CREATE|os.O_RDWR|os.O_TRUNC, 0o644)
	if err != nil {
		return err
	}
	defer f.Close()
	if err := f.Truncate(total); err != nil {
		return err
	}

	var downloaded atomic.Int64
	var writeMu sync.Mutex
	errCh := make(chan error, partCount)
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()

	job.Status = StatusRunning
	job.Downloaded = 0
	job.UpdatedAt = time.Now()

	var windowBytes atomic.Int64
	windowStart := time.Now()
	var lastEmitMu sync.Mutex
	lastEmit := time.Time{}

	emit := func(force bool) {
		lastEmitMu.Lock()
		defer lastEmitMu.Unlock()
		now := time.Now()
		if !force && now.Sub(lastEmit) < 150*time.Millisecond {
			return
		}
		elapsed := now.Sub(windowStart).Seconds()
		wb := windowBytes.Swap(0)
		if elapsed >= 0.35 {
			job.BytesPerSec = int64(float64(wb) / elapsed)
			windowStart = now
		}
		job.Downloaded = downloaded.Load()
		if job.BytesPerSec > 0 && job.TotalBytes > job.Downloaded {
			job.ETASeconds = (job.TotalBytes - job.Downloaded) / job.BytesPerSec
		} else {
			job.ETASeconds = 0
		}
		job.UpdatedAt = now
		lastEmit = now
		if onProgress != nil {
			onProgress(*job)
		}
	}

	var wg sync.WaitGroup
	for i := 0; i < partCount; i++ {
		start := int64(i) * partSize
		end := start + partSize - 1
		if i == partCount-1 {
			end = total - 1
		}
		wg.Add(1)
		go func(start, end int64) {
			defer wg.Done()
			if err := e.fetchRange(ctx, job.URL, start, end, f, &writeMu, &downloaded, &windowBytes, emit); err != nil {
				select {
				case errCh <- err:
				default:
				}
				cancel()
			}
		}(start, end)
	}

	done := make(chan struct{})
	go func() {
		ticker := time.NewTicker(200 * time.Millisecond)
		defer ticker.Stop()
		for {
			select {
			case <-done:
				return
			case <-ticker.C:
				emit(false)
			}
		}
	}()

	wg.Wait()
	close(done)
	emit(true)

	select {
	case err := <-errCh:
		if err != nil && ctx.Err() == nil {
			return err
		}
	default:
	}
	if ctx.Err() != nil {
		return ctx.Err()
	}
	job.Downloaded = total
	return nil
}

func (e *Engine) fetchRange(
	ctx context.Context,
	rawURL string,
	start, end int64,
	f *os.File,
	writeMu *sync.Mutex,
	downloaded *atomic.Int64,
	windowBytes *atomic.Int64,
	emit func(bool),
) error {
	const maxPartRetries = 3
	cursor := start
	var lastErr error
	for attempt := 0; attempt < maxPartRetries; attempt++ {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		n, err := e.fetchRangeOnce(ctx, rawURL, cursor, end, f, writeMu, downloaded, windowBytes, emit)
		cursor += n
		if err == nil && cursor > end {
			return nil
		}
		if err == nil && cursor <= end {
			// Short read — continue from cursor without counting as hard failure
			lastErr = fmt.Errorf("short range body at %d/%d", cursor, end)
			continue
		}
		lastErr = err
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(time.Duration(attempt+1) * 400 * time.Millisecond):
		}
	}
	if cursor > end {
		return nil
	}
	return lastErr
}

func (e *Engine) fetchRangeOnce(
	ctx context.Context,
	rawURL string,
	start, end int64,
	f *os.File,
	writeMu *sync.Mutex,
	downloaded *atomic.Int64,
	windowBytes *atomic.Int64,
	emit func(bool),
) (int64, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return 0, err
	}
	req.Header.Set("User-Agent", "StreamVault/0.1")
	req.Header.Set("Range", fmt.Sprintf("bytes=%d-%d", start, end))

	resp, err := e.client.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusPartialContent {
		return 0, fmt.Errorf("range %d-%d failed: HTTP %d", start, end, resp.StatusCode)
	}
	rangeStart, rangeEnd, _, ok := parseContentRange(resp.Header.Get("Content-Range"))
	if !ok || rangeStart != start || rangeEnd < start || rangeEnd > end {
		return 0, fmt.Errorf("range %d-%d returned invalid Content-Range %q", start, end, resp.Header.Get("Content-Range"))
	}

	buf := make([]byte, multipartChunkSize)
	offset := start
	for {
		n, readErr := resp.Body.Read(rateBuffer(ctx, buf))
		if n > 0 {
			canWrite := int64(n)
			if offset+canWrite-1 > end {
				canWrite = end - offset + 1
			}
			if err := waitForBytes(ctx, n); err != nil {
				return offset - start, err
			}
			writeMu.Lock()
			_, werr := f.WriteAt(buf[:canWrite], offset)
			writeMu.Unlock()
			if werr != nil {
				return offset - start, werr
			}
			offset += canWrite
			downloaded.Add(canWrite)
			windowBytes.Add(canWrite)
			emit(false)
		}
		if readErr == io.EOF {
			return offset - start, nil
		}
		if readErr != nil {
			if ctx.Err() != nil {
				return offset - start, ctx.Err()
			}
			return offset - start, readErr
		}
		if ctx.Err() != nil {
			return offset - start, ctx.Err()
		}
	}
}
