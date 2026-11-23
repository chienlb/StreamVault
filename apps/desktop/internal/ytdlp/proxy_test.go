package ytdlp

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestLocalProxyTikTokDNS(t *testing.T) {
	bin := filepath.Join(os.Getenv("APPDATA"), "StreamVault", "tools", "yt-dlp.exe")
	if st, err := os.Stat(bin); err != nil || st.IsDir() {
		t.Skip("yt-dlp.exe not installed")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 75*time.Second)
	defer cancel()
	addr, stop, err := StartLocalProxy(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer stop()

	cmd := exec.CommandContext(ctx, bin,
		"--force-ipv4",
		"--proxy", proxyURL(addr),
		"--skip-download",
		"--print", "%(id)s",
		"--no-playlist",
		"--no-warnings",
		"https://www.tiktok.com/@scout2015/video/6718339390858298637",
	)
	out, err := cmd.CombinedOutput()
	msg := string(out)
	t.Log(msg)
	if err != nil {
		low := strings.ToLower(msg + err.Error())
		if strings.Contains(low, "could not resolve host") || strings.Contains(low, "resolving timed out") {
			t.Fatalf("proxy did not fix DNS: %v\n%s", err, msg)
		}
		// IP block / unavailable is OK for this DNS test
		if strings.Contains(low, "ip address is blocked") ||
			strings.Contains(low, "video not available") ||
			strings.Contains(low, "status code") {
			return
		}
		t.Fatalf("yt-dlp failed: %v\n%s", err, msg)
	}
	if !strings.Contains(msg, "6718339390858298637") {
		t.Fatalf("unexpected output: %s", msg)
	}
}
