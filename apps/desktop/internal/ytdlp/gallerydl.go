package ytdlp

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"github.com/streamvault/desktop/internal/downloader"
)

func galleryDLName() string {
	if runtime.GOOS == "windows" {
		return "gallery-dl.exe"
	}
	return "gallery-dl"
}

func DefaultGalleryDLPath(dataDir string) string {
	return filepath.Join(ToolsDir(dataDir), galleryDLName())
}

func FindGalleryDL(dataDir string) (string, bool) {
	p := DefaultGalleryDLPath(dataDir)
	if st, err := os.Stat(p); err == nil && !st.IsDir() {
		return p, true
	}
	if p, err := exec.LookPath(galleryDLName()); err == nil {
		return p, true
	}
	if p, err := exec.LookPath("gallery-dl"); err == nil {
		return p, true
	}
	return "", false
}

func EnsureGalleryDL(ctx context.Context, dataDir string) (string, error) {
	if p, ok := FindGalleryDL(dataDir); ok {
		return p, nil
	}
	if runtime.GOOS != "windows" {
		return "", fmt.Errorf("gallery-dl not found — install gallery-dl to download TikTok photo posts")
	}
	return installGalleryDLWindows(ctx, dataDir)
}

func installGalleryDLWindows(ctx context.Context, dataDir string) (string, error) {
	dir := ToolsDir(dataDir)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	dest := DefaultGalleryDLPath(dataDir)
	// Standalone Windows binary from gallery-dl releases
	url := "https://github.com/mikf/gallery-dl/releases/latest/download/gallery-dl.exe"
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return "", err
	}
	client := &http.Client{Timeout: 3 * time.Minute}
	resp, err := client.Do(req)
	if err != nil {
		return "", fmt.Errorf("download gallery-dl: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return "", fmt.Errorf("download gallery-dl: HTTP %d", resp.StatusCode)
	}
	tmp := dest + ".tmp"
	f, err := os.OpenFile(tmp, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o755)
	if err != nil {
		return "", err
	}
	if _, err := io.Copy(f, resp.Body); err != nil {
		f.Close()
		_ = os.Remove(tmp)
		return "", err
	}
	f.Close()
	_ = os.Remove(dest)
	if err := os.Rename(tmp, dest); err != nil {
		return "", err
	}
	return dest, nil
}

// DownloadPhotos runs gallery-dl for image slideshow posts (e.g. TikTok /photo/).
func DownloadPhotos(ctx context.Context, bin string, job *downloader.Job, downloadDir string, onProgress downloader.ProgressFunc) error {
	if err := os.MkdirAll(downloadDir, 0o755); err != nil {
		return err
	}
	sub := filepath.Join(downloadDir, "photos", sanitizeDir(job.ID[:8]))
	_ = os.MkdirAll(sub, 0o755)

	args := []string{
		"--dest", sub,
		"--filename", "{id}_{num}.{extension}",
	}
	if rate := downloader.SpeedLimit(ctx); rate > 0 {
		args = append(args, "--limit-rate", fmt.Sprint(rate))
	}
	args = append(args, job.URL)
	cmd := exec.CommandContext(ctx, bin, args...)
	cmd.Dir = sub
	hideConsole(cmd)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	stderr, err := cmd.StderrPipe()
	if err != nil {
		return err
	}
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("start gallery-dl: %w", err)
	}

	job.Status = downloader.StatusRunning
	job.FileName = "Downloading TikTok photos…"
	job.UpdatedAt = time.Now()
	if onProgress != nil {
		onProgress(*job)
	}

	var errBuf strings.Builder
	done := make(chan struct{}, 2)
	go func() {
		sc := bufio.NewScanner(stdout)
		n := 0
		for sc.Scan() {
			n++
			job.FileName = fmt.Sprintf("Photos… (%d files)", n)
			job.Downloaded = int64(n)
			job.UpdatedAt = time.Now()
			if onProgress != nil {
				onProgress(*job)
			}
		}
		done <- struct{}{}
	}()
	go func() {
		sc := bufio.NewScanner(stderr)
		for sc.Scan() {
			errBuf.WriteString(sc.Text())
			errBuf.WriteByte('\n')
		}
		done <- struct{}{}
	}()
	<-done
	<-done

	if err := cmd.Wait(); err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		msg := strings.TrimSpace(errBuf.String())
		if msg == "" {
			msg = err.Error()
		}
		if len(msg) > 400 {
			msg = msg[len(msg)-400:]
		}
		return fmt.Errorf("gallery-dl: %s", msg)
	}

	// Point job at the photos folder / first file
	entries, _ := os.ReadDir(sub)
	var files []string
	for _, e := range entries {
		if !e.IsDir() {
			files = append(files, filepath.Join(sub, e.Name()))
		}
	}
	if len(files) == 0 {
		// gallery-dl may nest deeper
		_ = filepath.Walk(sub, func(path string, info os.FileInfo, err error) error {
			if err == nil && !info.IsDir() {
				files = append(files, path)
			}
			return nil
		})
	}
	if len(files) == 0 {
		return fmt.Errorf("gallery-dl finished but no photos were saved (post may be private or region-blocked)")
	}

	job.SavePath = sub
	job.TempPath = sub
	job.FileName = fmt.Sprintf("%d photos", len(files))
	job.Downloaded = int64(len(files))
	job.TotalBytes = int64(len(files))
	now := time.Now()
	job.CompletedAt = &now
	job.Status = downloader.StatusCompleted
	job.UpdatedAt = now
	job.BytesPerSec = 0
	job.ETASeconds = 0
	if onProgress != nil {
		onProgress(*job)
	}
	return nil
}

func sanitizeDir(s string) string {
	s = strings.Map(func(r rune) rune {
		switch r {
		case '<', '>', ':', '"', '/', '\\', '|', '?', '*':
			return '_'
		default:
			return r
		}
	}, s)
	if s == "" {
		return "post"
	}
	return s
}
