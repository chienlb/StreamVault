package downloader

import (
	"fmt"
	"net/url"
	"strings"
)

// DRM / paid streaming we refuse to handle.
var drmBlockedHosts = []string{
	"netflix.com",
	"www.netflix.com",
	"disneyplus.com",
	"www.disneyplus.com",
	"hulu.com",
	"www.hulu.com",
	"primevideo.com",
	"www.primevideo.com",
	"spotify.com",
	"open.spotify.com",
}

// Site pages that should go through yt-dlp instead of raw HTTP.
var siteExtractHosts = []string{
	"youtube.com",
	"youtu.be",
	"m.youtube.com",
	"www.youtube.com",
	"music.youtube.com",
	"vimeo.com",
	"www.vimeo.com",
	"tiktok.com",
	"www.tiktok.com",
	"vm.tiktok.com",
	"facebook.com",
	"www.facebook.com",
	"fb.watch",
	"instagram.com",
	"www.instagram.com",
	"twitter.com",
	"x.com",
	"www.x.com",
	"twitch.tv",
	"www.twitch.tv",
	"bilibili.com",
	"www.bilibili.com",
	"dailymotion.com",
	"www.dailymotion.com",
}

const (
	EngineHTTP  = "http"
	EngineYTDLP = "ytdlp"
)

// ValidateURL accepts http(s) URLs; rejects DRM hosts.
func ValidateURL(raw string) error {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return fmt.Errorf("URL is required")
	}
	u, err := url.Parse(raw)
	if err != nil || u.Scheme == "" || u.Host == "" {
		return fmt.Errorf("invalid URL — paste a full https:// link")
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return fmt.Errorf("only http/https URLs are supported")
	}
	host := strings.ToLower(u.Hostname())
	for _, blocked := range drmBlockedHosts {
		if host == blocked || strings.HasSuffix(host, "."+blocked) {
			return fmt.Errorf("%s uses DRM/protected streams and is not supported", blocked)
		}
	}
	return nil
}

// Deprecated: use ValidateURL.
func ValidateDirectURL(raw string) error {
	return ValidateURL(raw)
}

func hostMatches(host string, list []string) bool {
	host = strings.ToLower(host)
	for _, h := range list {
		if host == h || strings.HasSuffix(host, "."+h) {
			return true
		}
	}
	return false
}

// Ephemeral CDN / stream hosts captured by the browser extension. These URLs
// expire quickly and usually need cookies — prefer the page URL + yt-dlp.
var ephemeralCDNHosts = []string{
	"googlevideo.com",
	"ytimg.com",
	"ggpht.com",
	"tiktokcdn.com",
	"tiktokcdn-us.com",
	"tiktokv.com",
	"byteoversea.com",
	"ibyteimg.com",
	"musical.ly",
	"fbcdn.net",
	"cdninstagram.com",
	"twimg.com",
	"video.twimg.com",
	"vimeocdn.com",
	"akamaized.net",
}

// Direct file extensions downloaded via HTTP multipart (any file type, not only video).
var directFileExt = []string{
	".mp4", ".m4v", ".webm", ".mkv", ".mov", ".avi", ".flv", ".ts",
	".mp3", ".m4a", ".aac", ".wav", ".flac", ".ogg", ".opus", ".wma",
	".m3u8", ".mpd",
	".pdf", ".zip", ".rar", ".7z", ".tar", ".gz", ".bz2", ".xz", ".tgz",
	".iso", ".img", ".dmg", ".apk", ".ipa", ".exe", ".msi", ".deb", ".rpm",
	".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".svg", ".heic",
	".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".txt", ".csv", ".json",
	".epub", ".mobi", ".psd", ".ai", ".sketch",
}

func hasDirectFileExt(path string) bool {
	path = strings.ToLower(path)
	for _, ext := range directFileExt {
		if strings.HasSuffix(path, ext) {
			return true
		}
	}
	return false
}

// Deprecated name kept for older call sites.
func hasDirectMediaExt(path string) bool {
	return hasDirectFileExt(path)
}

// ChooseEngine returns http for direct files, ytdlp for site / article pages.
func ChooseEngine(raw string) string {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return EngineHTTP
	}
	host := strings.ToLower(u.Hostname())
	if hostMatches(host, siteExtractHosts) {
		return EngineYTDLP
	}
	if hasDirectFileExt(u.Path) {
		return EngineHTTP
	}
	// News / CMS pages (e.g. …/video/….html) — yt-dlp generic extractor.
	path := strings.ToLower(u.Path)
	if strings.HasSuffix(path, ".html") || strings.HasSuffix(path, ".htm") ||
		strings.Contains(path, "/video/") || strings.Contains(path, "/videos/") ||
		strings.Contains(path, "/watch") {
		return EngineYTDLP
	}
	return EngineHTTP
}

// IsEphemeralCDN reports media CDN hosts that should not be downloaded via raw HTTP.
func IsEphemeralCDN(raw string) bool {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return false
	}
	return hostMatches(strings.ToLower(u.Hostname()), ephemeralCDNHosts)
}

// IsSitePage reports watch/share pages that yt-dlp can extract.
func IsSitePage(raw string) bool {
	return ChooseEngine(raw) == EngineYTDLP
}

// ResolveDownloadURL picks the URL that should actually be enqueued.
// Extension captures often send googlevideo/tiktokcdn links; when a site pageUrl
// is present we download that page with yt-dlp instead.
func ResolveDownloadURL(mediaURL, pageURL string) string {
	mediaURL = strings.TrimSpace(mediaURL)
	pageURL = strings.TrimSpace(pageURL)
	if mediaURL == "" {
		return pageURL
	}
	if IsSitePage(mediaURL) {
		return mediaURL
	}
	if IsEphemeralCDN(mediaURL) && IsSitePage(pageURL) {
		return pageURL
	}
	// googlevideo without pageUrl — still try ytdlp on the media URL? No, yt-dlp
	// needs the watch page. Leave as-is so Validate/Add can fail with a clear path.
	return mediaURL
}

func isHTMLContentType(ct string) bool {
	ct = strings.ToLower(strings.TrimSpace(strings.Split(ct, ";")[0]))
	return ct == "text/html" || ct == "application/xhtml+xml" || ct == "text/xml"
}

func extensionForContentType(ct string) string {
	ct = strings.ToLower(strings.TrimSpace(strings.Split(ct, ";")[0]))
	switch ct {
	case "video/mp4":
		return ".mp4"
	case "video/webm":
		return ".webm"
	case "video/x-matroska", "video/mkv":
		return ".mkv"
	case "video/quicktime":
		return ".mov"
	case "audio/mpeg":
		return ".mp3"
	case "audio/mp4", "audio/aac":
		return ".m4a"
	case "audio/wav", "audio/x-wav":
		return ".wav"
	case "application/pdf":
		return ".pdf"
	case "application/zip", "application/x-zip-compressed":
		return ".zip"
	case "application/x-rar-compressed", "application/vnd.rar":
		return ".rar"
	case "application/x-7z-compressed":
		return ".7z"
	case "application/gzip":
		return ".gz"
	case "application/x-tar":
		return ".tar"
	case "application/octet-stream":
		return ""
	case "application/msword":
		return ".doc"
	case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
		return ".docx"
	case "image/jpeg":
		return ".jpg"
	case "image/png":
		return ".png"
	case "image/webp":
		return ".webp"
	case "image/gif":
		return ".gif"
	default:
		return ""
	}
}

func ensureExtension(name, ct string) string {
	if name == "" {
		return name
	}
	if strings.Contains(name, ".") {
		return name
	}
	if ext := extensionForContentType(ct); ext != "" {
		return name + ext
	}
	return name
}
