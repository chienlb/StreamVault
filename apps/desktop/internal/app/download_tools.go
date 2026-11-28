package app

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"github.com/streamvault/desktop/internal/downloader"
	"github.com/streamvault/desktop/internal/ytdlp"
)

type BatchResult struct {
	Added  int      `json:"added"`
	Failed []string `json:"failed"`
}

func (a *App) AddBatch(urls []string, scheduledAt string) (BatchResult, error) {
	if len(urls) == 0 || len(urls) > 100 {
		return BatchResult{}, fmt.Errorf("enter between 1 and 100 URLs")
	}
	if len(urls) > 1 && !a.CanUseProFeature("batchDownload") {
		return BatchResult{}, fmt.Errorf("batch downloads require an eligible license")
	}
	var when *time.Time
	if scheduledAt != "" {
		if !a.CanUseProFeature("schedule") {
			return BatchResult{}, fmt.Errorf("scheduled downloads require an eligible license")
		}
		parsed, err := time.Parse(time.RFC3339, scheduledAt)
		if err != nil || !parsed.After(time.Now()) {
			return BatchResult{}, fmt.Errorf("choose a future download time")
		}
		when = &parsed
	}
	for i, raw := range urls {
		if err := downloader.ValidateURL(strings.TrimSpace(raw)); err != nil {
			return BatchResult{}, fmt.Errorf("URL %d: %w", i+1, err)
		}
	}
	result := BatchResult{Failed: []string{}}
	for _, raw := range urls {
		if _, err := a.queue.AddAt(strings.TrimSpace(raw), when); err != nil {
			result.Failed = append(result.Failed, raw)
			continue
		}
		result.Added++
	}
	return result, nil
}

func (a *App) ConvertDownload(id, format string) (string, error) {
	if !a.CanUseProFeature("convert") {
		return "", fmt.Errorf("conversion requires an eligible license")
	}
	job, err := a.queue.Get(id)
	if err != nil || job.Status != downloader.StatusCompleted {
		return "", fmt.Errorf("select a completed download")
	}
	var encoding []string
	switch format {
	case "mp4":
		encoding = []string{"-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart"}
	case "mkv":
		encoding = []string{"-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac"}
	case "mp3":
		encoding = []string{"-vn", "-c:a", "libmp3lame", "-q:a", "2"}
	default:
		return "", fmt.Errorf("unsupported conversion format")
	}
	source, err := filepath.Abs(job.SavePath)
	if err != nil {
		return "", err
	}
	info, err := os.Stat(source)
	if err != nil || !info.Mode().IsRegular() {
		return "", fmt.Errorf("the downloaded file is unavailable")
	}
	ctx := a.ctx
	if ctx == nil {
		ctx = context.Background()
	}
	binary, err := ytdlp.EnsureFFmpeg(ctx, a.dataDir)
	if err != nil {
		return "", err
	}
	tempDir, err := os.MkdirTemp(filepath.Dir(source), ".streamvault-convert-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(tempDir)
	temp := filepath.Join(tempDir, "output."+format)
	args := []string{"-nostdin", "-hide_banner", "-loglevel", "error", "-protocol_whitelist", "file", "-i", source, "-sn", "-dn", "-map_metadata", "-1"}
	args = append(args, encoding...)
	args = append(args, temp)
	cmd := exec.CommandContext(ctx, binary, args...)
	ytdlp.HideToolConsole(cmd)
	if err := cmd.Run(); err != nil {
		return "", fmt.Errorf("FFmpeg could not convert the selected file: %w", err)
	}
	dest := strings.TrimSuffix(source, filepath.Ext(source)) + "-converted." + format
	// Linking publishes the finished file atomically and refuses to overwrite existing output.
	if err := os.Link(temp, dest); err != nil {
		return "", fmt.Errorf("could not save %s: %w", filepath.Base(dest), err)
	}
	return dest, nil
}
