package ytdlp

import (
	"fmt"
	"net/url"
	"regexp"
	"strings"
)

var tiktokPhotoRe = regexp.MustCompile(`(?i)^https?://(?:www\.)?tiktok\.com/@[^/]+/photo/(\d+)`)
var tiktokPhotoPathRe = regexp.MustCompile(`(?i)^/@[^/]+/photo/\d+/?$`)

// IsTikTokPhoto reports slideshow/photo posts that yt-dlp cannot download as video.
func IsTikTokPhoto(raw string) bool {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
		return false
	}
	host := strings.ToLower(u.Hostname())
	if host != "tiktok.com" && !strings.HasSuffix(host, ".tiktok.com") {
		return false
	}
	return tiktokPhotoPathRe.MatchString(u.Path)
}

// TikTokPhotoToVideoURL rewrites /photo/ → /video/ (often yields audio-only in yt-dlp).
func TikTokPhotoToVideoURL(raw string) (string, bool) {
	m := tiktokPhotoRe.FindStringSubmatch(strings.TrimSpace(raw))
	if len(m) < 2 {
		return "", false
	}
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return "", false
	}
	// Rebuild as /@user/video/ID
	parts := strings.Split(strings.Trim(u.Path, "/"), "/")
	if len(parts) < 3 {
		return "", false
	}
	user := parts[0] // @name
	id := m[1]
	return fmt.Sprintf("%s://%s/%s/video/%s", u.Scheme, u.Host, user, id), true
}
