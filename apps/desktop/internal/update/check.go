package update

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"
)

// Build scripts can set AppVersion and DefaultManifestURL through Go linker flags.
var AppVersion = "0.1.1"
var DefaultManifestURL string

const legacyManifestURL = "https://raw.githubusercontent.com/streamvault/releases/main/update.json"
const maxManifestBytes = 64 * 1024

var stableVersion = regexp.MustCompile(`^v?(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$`)

type Manifest struct {
	Version    string `json:"version"`
	ReleasedAt string `json:"releasedAt"`
	Notes      string `json:"notes"`
	WindowsURL string `json:"windowsUrl,omitempty"`
	MacosURL   string `json:"macosUrl,omitempty"`
}

type Result struct {
	CurrentVersion  string `json:"currentVersion"`
	LatestVersion   string `json:"latestVersion"`
	UpdateAvailable bool   `json:"updateAvailable"`
	Notes           string `json:"notes"`
	DownloadURL     string `json:"downloadUrl,omitempty"`
	CheckedAt       string `json:"checkedAt"`
}

func ManifestURL(saved string) string {
	saved = strings.TrimSpace(saved)
	if saved == "" || saved == legacyManifestURL {
		return DefaultManifestURL
	}
	return saved
}

func Check(manifestURL string) (Result, error) {
	manifestURL = ManifestURL(manifestURL)
	if manifestURL == "" {
		return Result{}, fmt.Errorf("configure an update manifest URL in Settings")
	}
	if !isHTTPS(manifestURL) {
		return Result{}, fmt.Errorf("the update manifest URL must use HTTPS")
	}
	client := &http.Client{
		Timeout: 10 * time.Second,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 10 || !isHTTPS(req.URL.String()) {
				return fmt.Errorf("invalid update manifest redirect")
			}
			return nil
		},
	}
	return check(client, manifestURL, runtime.GOOS)
}

func check(client *http.Client, manifestURL, platform string) (Result, error) {
	resp, err := client.Get(manifestURL)
	if err != nil {
		return Result{}, fmt.Errorf("could not reach the update server")
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return Result{}, fmt.Errorf("update server returned HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxManifestBytes+1))
	if err != nil {
		return Result{}, fmt.Errorf("could not read the update manifest: %w", err)
	}
	var manifest Manifest
	if len(body) > maxManifestBytes || json.Unmarshal(body, &manifest) != nil {
		return Result{}, fmt.Errorf("invalid update manifest")
	}
	current, err := parseVersion(AppVersion)
	if err != nil {
		return Result{}, err
	}
	latest, err := parseVersion(manifest.Version)
	if err != nil {
		return Result{}, err
	}
	result := Result{
		CurrentVersion: AppVersion,
		LatestVersion:  strings.TrimPrefix(manifest.Version, "v"),
		CheckedAt:      time.Now().UTC().Format(time.RFC3339),
	}
	for i := range latest {
		if latest[i] != current[i] {
			result.UpdateAvailable = latest[i] > current[i]
			break
		}
	}
	if result.UpdateAvailable {
		result.Notes = manifest.Notes
		switch platform {
		case "windows":
			result.DownloadURL = manifest.WindowsURL
		case "darwin":
			result.DownloadURL = manifest.MacosURL
		}
		if result.DownloadURL != "" && !isHTTPS(result.DownloadURL) {
			return Result{}, fmt.Errorf("the update download URL must use HTTPS")
		}
	}
	return result, nil
}

func isHTTPS(raw string) bool {
	parsed, err := url.Parse(raw)
	return err == nil && parsed.Scheme == "https" && parsed.Hostname() != "" && parsed.User == nil
}

func parseVersion(version string) ([3]uint64, error) {
	var numbers [3]uint64
	parts := stableVersion.FindStringSubmatch(version)
	if parts == nil {
		return numbers, fmt.Errorf("expected a stable update version in major.minor.patch format")
	}
	for i, part := range parts[1:] {
		number, err := strconv.ParseUint(part, 10, 64)
		if err != nil {
			return numbers, fmt.Errorf("invalid update version: %w", err)
		}
		numbers[i] = number
	}
	return numbers, nil
}
