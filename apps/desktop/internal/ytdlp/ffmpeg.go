package ytdlp

import (
	"archive/zip"
	"context"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

func HideToolConsole(cmd *exec.Cmd) {
	hideConsole(cmd)
}

func ffmpegBinName() string {
	if runtime.GOOS == "windows" {
		return "ffmpeg.exe"
	}
	return "ffmpeg"
}

func DefaultFFmpegPath(dataDir string) string {
	return filepath.Join(ToolsDir(dataDir), ffmpegBinName())
}

// FindFFmpeg returns ffmpeg path from tools dir or PATH.
func FindFFmpeg(dataDir string) (string, bool) {
	p := DefaultFFmpegPath(dataDir)
	if st, err := os.Stat(p); err == nil && !st.IsDir() {
		return p, true
	}
	if p, err := exec.LookPath(ffmpegBinName()); err == nil {
		return p, true
	}
	if p, err := exec.LookPath("ffmpeg"); err == nil {
		return p, true
	}
	return "", false
}

var ffmpegInstall sync.Mutex

// EnsureFFmpeg finds or downloads a Windows/Linux ffmpeg binary into tools/.
func EnsureFFmpeg(ctx context.Context, dataDir string) (string, error) {
	ffmpegInstall.Lock()
	defer ffmpegInstall.Unlock()
	if p, ok := FindFFmpeg(dataDir); ok {
		return p, nil
	}
	if runtime.GOOS != "windows" {
		return "", fmt.Errorf("FFmpeg not found. Install FFmpeg and add it to PATH")
	}
	if err := ctx.Err(); err != nil {
		return "", err
	}
	return installFFmpegWindows(ctx, dataDir)
}

func installFFmpegWindows(ctx context.Context, dataDir string) (string, error) {
	dir := ToolsDir(dataDir)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	// Official yt-dlp maintained builds (GPL).
	zipURL := "https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip"
	tmpZip := filepath.Join(dir, "ffmpeg-download.zip")
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, zipURL, nil)
	if err != nil {
		return "", err
	}
	client := &http.Client{Timeout: 8 * time.Minute}
	resp, err := client.Do(req)
	if err != nil {
		return "", fmt.Errorf("download ffmpeg: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return "", fmt.Errorf("download ffmpeg: HTTP %d", resp.StatusCode)
	}
	f, err := os.Create(tmpZip)
	if err != nil {
		return "", err
	}
	if _, err := io.Copy(f, resp.Body); err != nil {
		f.Close()
		_ = os.Remove(tmpZip)
		return "", err
	}
	f.Close()
	defer os.Remove(tmpZip)

	zr, err := zip.OpenReader(tmpZip)
	if err != nil {
		return "", err
	}
	defer zr.Close()

	dest := DefaultFFmpegPath(dataDir)
	found := false
	for _, zf := range zr.File {
		base := filepath.Base(zf.Name)
		if !strings.EqualFold(base, "ffmpeg.exe") {
			continue
		}
		if err := extractZipFile(zf, dest); err != nil {
			return "", err
		}
		found = true
		break
	}
	if !found {
		return "", fmt.Errorf("ffmpeg.exe not found inside archive")
	}
	return dest, nil
}

func extractZipFile(zf *zip.File, dest string) error {
	rc, err := zf.Open()
	if err != nil {
		return err
	}
	defer rc.Close()
	out, err := os.OpenFile(dest, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o755)
	if err != nil {
		return err
	}
	defer out.Close()
	_, err = io.Copy(out, rc)
	return err
}
