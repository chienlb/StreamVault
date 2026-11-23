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
	multipartMinSize   = 4 * 1024 * 1024 // 4 MiB
	multipartParts     = 8
	multipartChunkSize = 1024 * 1024 // 1 MiB read buffer per part
)

// downloadMultipart splits a Range-capable file across parallel connections.
func (e *Engine) downloadMultipart(ctx context.Context, job *Job, onProgress ProgressFunc) error {
	total := job.TotalBytes
	if total <= 0 || !job.SupportsRange {
		return fmt.Errorf("multipart not applicable")
	}

	partCount := multipartParts
	partSize := total / int64(partCount)
	if partSize < 512*1024 {
		partCount = 4
		partSize = total / int64(partCount)
	}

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
		if !force && now.Sub(lastEmit) < 200*time.Millisecond {
			return
		}
		elapsed := now.Sub(windowStart).Seconds()
		wb := windowBytes.Swap(0)
		if elapsed >= 0.4 {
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
		ticker := time.NewTicker(250 * time.Millisecond)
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
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "StreamVault/0.1")
	req.Header.Set("Range", fmt.Sprintf("bytes=%d-%d", start, end))

	resp, err := e.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusPartialContent && resp.StatusCode != http.StatusOK {
		return fmt.Errorf("range %d-%d failed: HTTP %d", start, end, resp.StatusCode)
	}

	buf := make([]byte, multipartChunkSize)
	offset := start
	for {
		n, readErr := resp.Body.Read(buf)
		if n > 0 {
			writeMu.Lock()
			_, werr := f.WriteAt(buf[:n], offset)
			writeMu.Unlock()
			if werr != nil {
				return werr
			}
			offset += int64(n)
			downloaded.Add(int64(n))
			windowBytes.Add(int64(n))
			emit(false)
		}
		if readErr == io.EOF {
			return nil
		}
		if readErr != nil {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			return readErr
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
	}
}
