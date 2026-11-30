package ytdlp

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"github.com/streamvault/desktop/internal/downloader"
)

const (
	galleryDLReleaseAPI     = "https://codeberg.org/api/v1/repos/mikf/gallery-dl/releases/latest"
	galleryDLInstallTimeout = 15 * time.Minute
	galleryDLTLSHandshake   = 60 * time.Second
)

type galleryDLRelease struct {
	Assets []struct {
		Name               string `json:"name"`
		BrowserDownloadURL string `json:"browser_download_url"`
	} `json:"assets"`
}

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
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.TLSHandshakeTimeout = galleryDLTLSHandshake
	transport.ResponseHeaderTimeout = galleryDLTLSHandshake
	client := &http.Client{
		Timeout:   galleryDLInstallTimeout,
		Transport: transport,
	}
	downloadURL, curlErr := latestGalleryDLWindowsAssetWithCurl(ctx, galleryDLReleaseAPI)
	if curlErr != nil {
		fallbackURL, httpErr := latestGalleryDLWindowsAsset(ctx, client, galleryDLReleaseAPI)
		if httpErr != nil {
			return "", fmt.Errorf("find gallery-dl release: curl: %v; Go HTTP: %w", curlErr, httpErr)
		}
		downloadURL = fallbackURL
	}
	tmp := dest + ".tmp"
	if err := downloadGalleryDLAssetWithCurl(ctx, downloadURL, tmp); err != nil {
		if goErr := downloadGalleryDLAssetWithHTTP(ctx, client, downloadURL, tmp); goErr != nil {
			_ = os.Remove(tmp)
			return "", fmt.Errorf("download gallery-dl: curl: %v; Go HTTP: %w", err, goErr)
		}
	}
	if err := verifyGalleryDLWindowsBinary(tmp); err != nil {
		_ = os.Remove(tmp)
		return "", err
	}
	_ = os.Remove(dest)
	if err := os.Rename(tmp, dest); err != nil {
		return "", err
	}
	return dest, nil
}

func latestGalleryDLWindowsAssetWithCurl(ctx context.Context, apiURL string) (string, error) {
	data, err := runGalleryDLCurl(ctx, apiURL, "")
	if err != nil {
		return "", err
	}
	return galleryDLWindowsAssetFromJSON(data)
}

func galleryDLWindowsAssetFromJSON(data []byte) (string, error) {
	var release galleryDLRelease
	if err := json.Unmarshal(data, &release); err != nil {
		return "", fmt.Errorf("decode release metadata: %w", err)
	}
	for _, asset := range release.Assets {
		if asset.Name != "gallery-dl.exe" {
			continue
		}
		assetURL, err := url.Parse(asset.BrowserDownloadURL)
		if err != nil || assetURL.Scheme != "https" || assetURL.Hostname() != "codeberg.org" {
			return "", fmt.Errorf("gallery-dl release contains an invalid Windows download URL")
		}
		return assetURL.String(), nil
	}
	return "", fmt.Errorf("latest release does not contain gallery-dl.exe")
}

func downloadGalleryDLAssetWithCurl(ctx context.Context, downloadURL, dest string) error {
	_, err := runGalleryDLCurl(ctx, downloadURL, dest)
	return err
}

func downloadGalleryDLAssetWithHTTP(ctx context.Context, client *http.Client, downloadURL, dest string) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, downloadURL, nil)
	if err != nil {
		return err
	}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	f, err := os.OpenFile(dest, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o755)
	if err != nil {
		return err
	}
	n, copyErr := io.Copy(f, resp.Body)
	closeErr := f.Close()
	if copyErr != nil {
		return copyErr
	}
	if closeErr != nil {
		return closeErr
	}
	if resp.ContentLength > 0 && n != resp.ContentLength {
		return io.ErrUnexpectedEOF
	}
	return nil
}

func runGalleryDLCurl(ctx context.Context, targetURL, outputPath string) ([]byte, error) {
	bin, err := exec.LookPath("curl.exe")
	if err != nil {
		return nil, fmt.Errorf("curl.exe not found: %w", err)
	}
	args := []string{
		"--fail", "--location", "--silent", "--show-error",
		"--connect-timeout", "60", "--max-time", "900",
		"--retry", "2", "--retry-delay", "2",
	}
	if outputPath != "" {
		args = append(args, "--output", outputPath)
	}
	args = append(args, targetURL)
	cmd := exec.CommandContext(ctx, bin, args...)
	hideConsole(cmd)
	output, err := cmd.CombinedOutput()
	if err != nil {
		detail := strings.TrimSpace(string(output))
		if detail != "" {
			return nil, fmt.Errorf("%w: %s", err, detail)
		}
		return nil, err
	}
	return output, nil
}

func verifyGalleryDLWindowsBinary(path string) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	var signature [2]byte
	if _, err := io.ReadFull(f, signature[:]); err != nil {
		return fmt.Errorf("downloaded gallery-dl.exe is incomplete: %w", err)
	}
	if string(signature[:]) != "MZ" {
		return fmt.Errorf("downloaded gallery-dl.exe is not a valid Windows executable")
	}
	return nil
}

func latestGalleryDLWindowsAsset(ctx context.Context, client *http.Client, apiURL string) (string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, apiURL, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "StreamVault")
	resp, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= http.StatusBadRequest {
		return "", fmt.Errorf("release API: HTTP %d", resp.StatusCode)
	}
	data, err := io.ReadAll(resp.Body)
	if err != nil {
		return "", fmt.Errorf("read release metadata: %w", err)
	}
	return galleryDLWindowsAssetFromJSON(data)
}

// DownloadPhotos runs gallery-dl for image slideshow posts (e.g. TikTok /photo/).
func DownloadPhotos(ctx context.Context, bin string, job *downloader.Job, downloadDir string, onProgress downloader.ProgressFunc) error {
	if err := os.MkdirAll(downloadDir, 0o755); err != nil {
		return err
	}
	sub := filepath.Join(downloadDir, "photos", sanitizeDir(job.ID))
	if err := os.MkdirAll(sub, 0o755); err != nil {
		return err
	}

	args := []string{
		"--destination", sub,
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
	files, totalBytes, err := downloadedPhotoFiles(sub)
	if err != nil {
		return fmt.Errorf("read downloaded TikTok photos: %w", err)
	}
	if len(files) == 0 {
		return fmt.Errorf("gallery-dl finished but no photos were saved (post may be private or region-blocked)")
	}

	job.SavePath = sub
	job.TempPath = sub
	job.FileName = fmt.Sprintf("%d photos", len(files))
	job.Downloaded = totalBytes
	job.TotalBytes = totalBytes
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

func downloadedPhotoFiles(root string) ([]string, int64, error) {
	var files []string
	var totalBytes int64
	err := filepath.Walk(root, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		if info.IsDir() {
			return nil
		}
		files = append(files, path)
		totalBytes += info.Size()
		return nil
	})
	return files, totalBytes, err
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
