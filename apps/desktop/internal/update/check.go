package update

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"
)

const AppVersion = "0.1.0"

type Manifest struct {
	Version    string `json:"version"`
	ReleasedAt string `json:"releasedAt"`
	Notes      string `json:"notes"`
	WindowsURL string `json:"windowsUrl,omitempty"`
	MacosURL   string `json:"macosUrl,omitempty"`
}

type Result struct {
	CurrentVersion string   `json:"currentVersion"`
	LatestVersion  string   `json:"latestVersion"`
	UpdateAvailable bool    `json:"updateAvailable"`
	Notes          string   `json:"notes"`
	DownloadURL    string   `json:"downloadUrl,omitempty"`
	CheckedAt      string   `json:"checkedAt"`
}

// DefaultManifestURL can be overridden via settings.
const DefaultManifestURL = "https://raw.githubusercontent.com/streamvault/releases/main/update.json"

func Check(manifestURL string) (Result, error) {
	if manifestURL == "" {
		manifestURL = DefaultManifestURL
	}
	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Get(manifestURL)
	if err != nil {
		// Soft-fail: treat as no update when offline / URL missing
		return Result{
			CurrentVersion:  AppVersion,
			LatestVersion:   AppVersion,
			UpdateAvailable: false,
			Notes:           "Update check unavailable: " + err.Error(),
			CheckedAt:       time.Now().UTC().Format(time.RFC3339),
		}, nil
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return Result{
			CurrentVersion:  AppVersion,
			LatestVersion:   AppVersion,
			UpdateAvailable: false,
			Notes:           fmt.Sprintf("Update check HTTP %d", resp.StatusCode),
			CheckedAt:       time.Now().UTC().Format(time.RFC3339),
		}, nil
	}
	var m Manifest
	if err := json.NewDecoder(resp.Body).Decode(&m); err != nil {
		return Result{}, err
	}
	available := compareVersions(m.Version, AppVersion) > 0
	return Result{
		CurrentVersion:  AppVersion,
		LatestVersion:   m.Version,
		UpdateAvailable: available,
		Notes:           m.Notes,
		DownloadURL:     m.WindowsURL,
		CheckedAt:       time.Now().UTC().Format(time.RFC3339),
	}, nil
}

func compareVersions(a, b string) int {
	ap := splitVer(a)
	bp := splitVer(b)
	n := len(ap)
	if len(bp) > n {
		n = len(bp)
	}
	for i := 0; i < n; i++ {
		var av, bv int
		if i < len(ap) {
			av = ap[i]
		}
		if i < len(bp) {
			bv = bp[i]
		}
		if av > bv {
			return 1
		}
		if av < bv {
			return -1
		}
	}
	return 0
}

func splitVer(v string) []int {
	v = strings.TrimPrefix(strings.TrimSpace(v), "v")
	parts := strings.Split(v, ".")
	out := make([]int, 0, len(parts))
	for _, p := range parts {
		var n int
		fmt.Sscanf(p, "%d", &n)
		out = append(out, n)
	}
	return out
}