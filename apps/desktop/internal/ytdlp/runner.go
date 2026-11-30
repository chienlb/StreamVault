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
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/streamvault/desktop/internal/downloader"
)

var (
	progressRe = regexp.MustCompile(`(?i)\[download\]\s+(\d+(?:\.\d+)?)%.*?of\s+~?\s*([\d.]+[KMGTkmgt]?i?B).*?(?:at\s+([\d.]+[KMGTkmgt]?i?B/s))?.*?(?:ETA\s+(\d+:\d+(?::\d+)?))?`)
	percentRe  = regexp.MustCompile(`(?i)\[download\]\s+(\d+(?:\.\d+)?)%`)
)

type Runner struct {
	BinPath string
	DataDir string
}

func ToolsDir(dataDir string) string {
	return filepath.Join(dataDir, "tools")
}

func DefaultBinPath(dataDir string) string {
	name := "yt-dlp"
	if runtime.GOOS == "windows" {
		name = "yt-dlp.exe"
	}
	return filepath.Join(ToolsDir(dataDir), name)
}

func FindOrInstall(ctx context.Context, dataDir string) (string, error) {
	// Prefer PATH first (often newer), then tools dir
	candidates := []string{}
	if p, err := exec.LookPath("yt-dlp"); err == nil {
		candidates = append(candidates, p)
	}
	if runtime.GOOS == "windows" {
		if p, err := exec.LookPath("yt-dlp.exe"); err == nil {
			candidates = append(candidates, p)
		}
	}
	candidates = append(candidates, DefaultBinPath(dataDir))
	for _, c := range candidates {
		if c == "" {
			continue
		}
		if st, err := os.Stat(c); err == nil && !st.IsDir() {
			return c, nil
		}
	}
	return install(ctx, dataDir)
}

func install(ctx context.Context, dataDir string) (string, error) {
	dir := ToolsDir(dataDir)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	dest := DefaultBinPath(dataDir)
	url := "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp"
	if runtime.GOOS == "windows" {
		url = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe"
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return "", err
	}
	client := &http.Client{Timeout: 3 * time.Minute}
	resp, err := client.Do(req)
	if err != nil {
		return "", fmt.Errorf("download yt-dlp: %w (or install yt-dlp on PATH)", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return "", fmt.Errorf("download yt-dlp: HTTP %d", resp.StatusCode)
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

// Download runs yt-dlp into downloadDir and updates job fields.
func (r *Runner) Download(ctx context.Context, job *downloader.Job, downloadDir string, onProgress downloader.ProgressFunc) error {
	if err := os.MkdirAll(downloadDir, 0o755); err != nil {
		return err
	}

	dataDir := r.DataDir
	if dataDir == "" {
		if strings.EqualFold(filepath.Base(filepath.Dir(r.BinPath)), "tools") {
			dataDir = filepath.Dir(filepath.Dir(r.BinPath))
		} else if cfg, err := os.UserConfigDir(); err == nil {
			dataDir = filepath.Join(cfg, "StreamVault")
		}
	}

	// TikTok /photo/ = image slideshow — yt-dlp unsupported; use gallery-dl.
	if IsTikTokPhoto(job.URL) {
		job.FileName = "Preparing TikTok photo downloader…"
		job.Status = downloader.StatusRunning
		job.UpdatedAt = time.Now()
		if onProgress != nil {
			onProgress(*job)
		}
		gdl, err := EnsureGalleryDL(ctx, dataDir)
		if err != nil {
			return fmt.Errorf("this TikTok link is a photo post (/photo/), not a video. Install/gallery-dl failed: %w", err)
		}
		return DownloadPhotos(ctx, gdl, job, downloadDir, onProgress)
	}

	if r.BinPath == "" {
		return fmt.Errorf("yt-dlp binary not configured")
	}

	// Local proxy: yt-dlp's curl_cffi often can't talk to broken ISP DNS
	// (curl error 6/28) while Go/Windows resolver still works.
	proxyAddr, stopProxy, proxyErr := StartLocalProxy(ctx)
	if proxyErr == nil {
		defer stopProxy()
	} else {
		proxyAddr = ""
	}

	baseArgs, err := r.buildArgs(ctx, dataDir, downloadDir, job.URL, "", proxyAddr)
	if err != nil {
		return err
	}

	job.FileName = "Resolving with yt-dlp…"
	job.Status = downloader.StatusRunning
	job.UpdatedAt = time.Now()
	if onProgress != nil {
		onProgress(*job)
	}

	// TikTok often needs cookies immediately; YouTube first without (cookie DB may be locked).
	preferCookies := isTikTokURL(job.URL)
	var lastPath string
	var runErr error

	tryWithCookies := func() {
		browser := pickCookiesBrowser()
		if browser == "" {
			return
		}
		job.FileName = "Using browser cookies…"
		job.Error = ""
		job.UpdatedAt = time.Now()
		if onProgress != nil {
			onProgress(*job)
		}
		cookieArgs, _ := r.buildArgs(ctx, dataDir, downloadDir, job.URL, browser, proxyAddr)
		lastPath, runErr = r.runOnce(ctx, job, downloadDir, cookieArgs, onProgress)
	}

	if preferCookies {
		if pickCookiesBrowser() != "" {
			tryWithCookies()
		}
		if lastPath == "" && (runErr == nil || isCookieLockError(runErr.Error())) {
			job.FileName = "Downloading…"
			if onProgress != nil {
				onProgress(*job)
			}
			lastPath, runErr = r.runOnce(ctx, job, downloadDir, baseArgs, onProgress)
		}
	} else {
		lastPath, runErr = r.runOnce(ctx, job, downloadDir, baseArgs, onProgress)
		if runErr != nil && needsCookies(runErr.Error()) {
			tryWithCookies()
		}
	}
	if runErr != nil {
		return friendlyYTDLPError(runErr)
	}

	if lastPath == "" {
		lastPath = newestFile(downloadDir)
	}
	if lastPath == "" {
		return fmt.Errorf("yt-dlp finished but output file not found")
	}
	if !filepath.IsAbs(lastPath) {
		lastPath = filepath.Join(downloadDir, lastPath)
	}
	job.SavePath = lastPath
	job.TempPath = lastPath
	job.FileName = filepath.Base(lastPath)
	if st, err := os.Stat(lastPath); err == nil {
		job.Downloaded = st.Size()
		job.TotalBytes = st.Size()
	}
	job.BytesPerSec = 0
	job.ETASeconds = 0
	now := time.Now()
	job.CompletedAt = &now
	job.Status = downloader.StatusCompleted
	job.UpdatedAt = now
	if onProgress != nil {
		onProgress(*job)
	}
	return nil
}

func (r *Runner) buildArgs(ctx context.Context, dataDir, downloadDir, rawURL, cookiesBrowser, proxyAddr string) ([]string, error) {
	outTemplate := filepath.Join(downloadDir, "%(title).80B [%(id)s].%(ext)s")
	args := []string{
		"--no-playlist",
		"--newline",
		"--progress",
		"--no-warnings",
		"--force-ipv4",
		"--concurrent-fragments", "16",
		"--buffer-size", "1024K",
		"--http-chunk-size", "10M",
		"--retries", "10",
		"--fragment-retries", "10",
		"--retry-sleep", "linear=1::2",
		"--socket-timeout", "30",
		"-o", outTemplate,
		"--print", "after_move:filepath",
		"--print", "after_move:filename",
	}

	if proxyAddr != "" {
		args = append(args, "--proxy", proxyURL(proxyAddr))
	}

	if js := detectJSRuntime(); js != "" {
		args = append(args, "--js-runtimes", js)
		args = append(args, "--remote-components", "ejs:github")
	}

	if cookiesBrowser != "" {
		args = append(args, "--cookies-from-browser", cookiesBrowser)
	}

	if rate := downloader.SpeedLimit(ctx); rate > 0 {
		args = append(args, "--limit-rate", fmt.Sprint(rate), "--concurrent-fragments", "1", "--downloader", "native")
	} else if aria, err := exec.LookPath("aria2c"); err == nil && aria != "" {
		args = append(args,
			"--downloader", "aria2c",
			"--downloader-args", "aria2c:-x16 -s16 -k1M -j16 --file-allocation=none",
		)
	}

	ffmpegPath, ffErr := EnsureFFmpeg(ctx, dataDir)
	if ffErr == nil && ffmpegPath != "" {
		args = append(args,
			"--ffmpeg-location", filepath.Dir(ffmpegPath),
			// Prefer merge; fall back to any single progressive stream.
			"-f", "bv*+ba/b",
			"--merge-output-format", "mp4",
		)
	} else {
		// Do NOT require progressive mp4 — YouTube rarely offers it without JS/cookies.
		args = append(args, "-f", "bestvideo*+bestaudio/best")
	}
	args = append(args, rawURL)
	return args, nil
}

func (r *Runner) runOnce(ctx context.Context, job *downloader.Job, downloadDir string, args []string, onProgress downloader.ProgressFunc) (string, error) {
	cmd := exec.CommandContext(ctx, r.BinPath, args...)
	cmd.Dir = downloadDir
	hideConsole(cmd)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return "", err
	}
	stderr, err := cmd.StderrPipe()
	if err != nil {
		return "", err
	}
	if err := cmd.Start(); err != nil {
		return "", fmt.Errorf("start yt-dlp: %w", err)
	}

	var lastPath string
	var errBuf strings.Builder
	done := make(chan struct{})

	consume := func(rd io.Reader, isErr bool) {
		sc := bufio.NewScanner(rd)
		sc.Buffer(make([]byte, 0, 64*1024), 1024*1024)
		for sc.Scan() {
			line := sc.Text()
			if isErr {
				errBuf.WriteString(line)
				errBuf.WriteByte('\n')
			}
			if updateProgressFromLine(job, line) && onProgress != nil {
				onProgress(*job)
			}
			lower := strings.ToLower(line)
			if (strings.HasSuffix(lower, ".mp4") ||
				strings.HasSuffix(lower, ".webm") ||
				strings.HasSuffix(lower, ".mkv") ||
				strings.HasSuffix(lower, ".m4a") ||
				strings.HasSuffix(lower, ".mov")) &&
				!strings.Contains(line, "[download]") &&
				!strings.Contains(line, "%") {
				lastPath = strings.TrimSpace(line)
			}
		}
	}

	go func() {
		consume(stdout, false)
		done <- struct{}{}
	}()
	go func() {
		consume(stderr, true)
		done <- struct{}{}
	}()
	<-done
	<-done

	waitErr := cmd.Wait()
	if ctx.Err() != nil {
		return "", ctx.Err()
	}
	if waitErr != nil {
		msg := strings.TrimSpace(errBuf.String())
		if msg == "" {
			msg = waitErr.Error()
		}
		if len(msg) > 500 {
			msg = msg[len(msg)-500:]
		}
		return "", fmt.Errorf("%s", msg)
	}
	return lastPath, nil
}

func detectJSRuntime() string {
	if p, err := exec.LookPath("node"); err == nil && p != "" {
		return "node:" + p
	}
	if p, err := exec.LookPath("deno"); err == nil && p != "" {
		return "deno:" + p
	}
	if p, err := exec.LookPath("bun"); err == nil && p != "" {
		return "bun:" + p
	}
	return ""
}

func pickCookiesBrowser() string {
	// Edge first: WebView2/Edge cookie DB is often less locked than Chrome while browsing.
	order := []string{"edge", "firefox", "chrome", "brave", "chromium", "opera"}
	for _, b := range order {
		if browserLikelyInstalled(b) {
			return b
		}
	}
	return ""
}

func browserLikelyInstalled(name string) bool {
	switch strings.ToLower(name) {
	case "edge":
		paths := []string{
			os.Getenv("ProgramFiles(x86)") + `\Microsoft\Edge\Application\msedge.exe`,
			os.Getenv("ProgramFiles") + `\Microsoft\Edge\Application\msedge.exe`,
		}
		for _, p := range paths {
			if st, err := os.Stat(p); err == nil && !st.IsDir() {
				return true
			}
		}
	case "chrome":
		paths := []string{
			os.Getenv("ProgramFiles") + `\Google\Chrome\Application\chrome.exe`,
			os.Getenv("ProgramFiles(x86)") + `\Google\Chrome\Application\chrome.exe`,
			os.Getenv("LOCALAPPDATA") + `\Google\Chrome\Application\chrome.exe`,
		}
		for _, p := range paths {
			if st, err := os.Stat(p); err == nil && !st.IsDir() {
				return true
			}
		}
	case "firefox":
		paths := []string{
			os.Getenv("ProgramFiles") + `\Mozilla Firefox\firefox.exe`,
			os.Getenv("ProgramFiles(x86)") + `\Mozilla Firefox\firefox.exe`,
		}
		for _, p := range paths {
			if st, err := os.Stat(p); err == nil && !st.IsDir() {
				return true
			}
		}
	case "brave":
		p := os.Getenv("ProgramFiles") + `\BraveSoftware\Brave-Browser\Application\brave.exe`
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			return true
		}
	case "opera":
		p := os.Getenv("LOCALAPPDATA") + `\Programs\Opera\opera.exe`
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			return true
		}
	case "chromium":
		p := os.Getenv("LOCALAPPDATA") + `\Chromium\Application\chrome.exe`
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			return true
		}
	}
	return false
}

func isTikTokURL(rawURL string) bool {
	u := strings.ToLower(rawURL)
	return strings.Contains(u, "tiktok.com") || strings.Contains(u, "vm.tiktok.com")
}

func isCookieLockError(msg string) bool {
	l := strings.ToLower(msg)
	return strings.Contains(l, "could not copy") && strings.Contains(l, "cookie")
}

func needsCookies(msg string) bool {
	l := strings.ToLower(msg)
	if isCookieLockError(l) {
		return false
	}
	return strings.Contains(l, "sign in to confirm") ||
		strings.Contains(l, "not a bot") ||
		strings.Contains(l, "ip address is blocked") ||
		strings.Contains(l, "login required") ||
		strings.Contains(l, "private video") ||
		strings.Contains(l, "http error 429") ||
		strings.Contains(l, "requested format is not available")
}

func friendlyYTDLPError(err error) error {
	if err == nil {
		return nil
	}
	msg := err.Error()
	l := strings.ToLower(msg)
	switch {
	case strings.Contains(l, "could not copy") && strings.Contains(l, "cookie"):
		return fmt.Errorf("cannot read browser cookies while the browser is open — close Chrome/Edge completely, then retry (or export cookies.txt)")
	case strings.Contains(l, "could not resolve host") || strings.Contains(l, "could not contact dns") || strings.Contains(l, "resolving timed out"):
		return fmt.Errorf("DNS failed for this site — set PC DNS to 8.8.8.8 or 1.1.1.1, then retry")
	case strings.Contains(l, "sign in to confirm") || strings.Contains(l, "not a bot"):
		return fmt.Errorf("YouTube requires login cookies — close the browser and retry, or sign in to YouTube in Edge/Chrome first")
	case strings.Contains(l, "ip address is blocked"):
		return fmt.Errorf("TikTok blocked this IP — open the video while logged in, close the browser, then retry so cookies can be used")
	case strings.Contains(l, "requested format is not available"):
		return fmt.Errorf("no matching video format (YouTube anti-bot) — retry after closing the browser so cookies can be read")
	default:
		if len(msg) > 400 {
			msg = msg[len(msg)-400:]
		}
		return fmt.Errorf("yt-dlp: %s", msg)
	}
}

func updateProgressFromLine(job *downloader.Job, line string) bool {
	if m := progressRe.FindStringSubmatch(line); len(m) >= 2 {
		pct, _ := strconv.ParseFloat(m[1], 64)
		total := parseSize(m[2])
		speed := int64(0)
		if len(m) > 3 {
			speed = parseSize(m[3])
		}
		eta := int64(0)
		if len(m) > 4 && m[4] != "" {
			eta = parseETA(m[4])
		}
		if total > 0 {
			job.TotalBytes = total
			job.Downloaded = int64(float64(total) * pct / 100.0)
		}
		job.BytesPerSec = speed
		job.ETASeconds = eta
		job.UpdatedAt = time.Now()
		return true
	}
	if m := percentRe.FindStringSubmatch(line); len(m) == 2 {
		pct, _ := strconv.ParseFloat(m[1], 64)
		if job.TotalBytes > 0 {
			job.Downloaded = int64(float64(job.TotalBytes) * pct / 100.0)
			job.UpdatedAt = time.Now()
			return true
		}
	}
	if strings.Contains(line, "Destination:") {
		parts := strings.SplitN(line, "Destination:", 2)
		if len(parts) == 2 {
			name := strings.TrimSpace(parts[1])
			if name != "" {
				job.FileName = filepath.Base(name)
				job.UpdatedAt = time.Now()
				return true
			}
		}
	}
	return false
}

func parseSize(s string) int64 {
	s = strings.TrimSpace(s)
	s = strings.TrimSuffix(s, "/s")
	if s == "" {
		return 0
	}
	re := regexp.MustCompile(`(?i)^([\d.]+)\s*([KMGTkmgt]?i?B)?$`)
	m := re.FindStringSubmatch(s)
	if len(m) < 2 {
		return 0
	}
	v, _ := strconv.ParseFloat(m[1], 64)
	unit := strings.ToUpper(m[2])
	switch {
	case strings.HasPrefix(unit, "K"):
		v *= 1024
	case strings.HasPrefix(unit, "M"):
		v *= 1024 * 1024
	case strings.HasPrefix(unit, "G"):
		v *= 1024 * 1024 * 1024
	case strings.HasPrefix(unit, "T"):
		v *= 1024 * 1024 * 1024 * 1024
	}
	return int64(v)
}

func parseETA(s string) int64 {
	parts := strings.Split(s, ":")
	var h, m, sec int64
	switch len(parts) {
	case 3:
		h, _ = strconv.ParseInt(parts[0], 10, 64)
		m, _ = strconv.ParseInt(parts[1], 10, 64)
		sec, _ = strconv.ParseInt(parts[2], 10, 64)
	case 2:
		m, _ = strconv.ParseInt(parts[0], 10, 64)
		sec, _ = strconv.ParseInt(parts[1], 10, 64)
	default:
		return 0
	}
	return h*3600 + m*60 + sec
}

func newestFile(dir string) string {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return ""
	}
	var best string
	var bestT time.Time
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		name := e.Name()
		lower := strings.ToLower(name)
		if strings.HasSuffix(lower, ".part") || strings.HasSuffix(lower, ".ytdl") {
			continue
		}
		info, err := e.Info()
		if err != nil {
			continue
		}
		if best == "" || info.ModTime().After(bestT) {
			best = filepath.Join(dir, name)
			bestT = info.ModTime()
		}
	}
	return best
}

// Available reports whether binary exists (does not install).
func Available(dataDir string) (string, bool) {
	p := DefaultBinPath(dataDir)
	if st, err := os.Stat(p); err == nil && !st.IsDir() {
		return p, true
	}
	if p, err := exec.LookPath("yt-dlp"); err == nil {
		return p, true
	}
	if runtime.GOOS == "windows" {
		if p, err := exec.LookPath("yt-dlp.exe"); err == nil {
			return p, true
		}
	}
	return "", false
}

// Version runs yt-dlp --version
func Version(bin string) string {
	cmd := exec.Command(bin, "--version")
	hideConsole(cmd)
	out, err := cmd.Output()
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(out))
}

func ProbeTitle(ctx context.Context, bin, rawURL string) (string, error) {
	cmd := exec.CommandContext(ctx, bin, "--skip-download", "--print", "%(title)s", "--no-playlist", rawURL)
	hideConsole(cmd)
	out, err := cmd.Output()
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(string(out)), nil
}
