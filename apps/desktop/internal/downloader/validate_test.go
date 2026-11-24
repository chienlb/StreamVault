package downloader

import "testing"

func TestValidateURL(t *testing.T) {
	if err := ValidateURL("https://cdn.example.com/video.mp4"); err != nil {
		t.Fatalf("direct url should pass: %v", err)
	}
	if err := ValidateURL("https://www.youtube.com/watch?v=abc"); err != nil {
		t.Fatalf("youtube page should pass validation (ytdlp): %v", err)
	}
	if err := ValidateURL("https://www.netflix.com/watch/1"); err == nil {
		t.Fatal("netflix should fail")
	}
	if err := ValidateURL("not-a-url"); err == nil {
		t.Fatal("invalid should fail")
	}
}

func TestChooseEngine(t *testing.T) {
	if ChooseEngine("https://www.youtube.com/watch?v=abc") != EngineYTDLP {
		t.Fatal("youtube → ytdlp")
	}
	if ChooseEngine("https://cdn.example.com/a.mp4") != EngineHTTP {
		t.Fatal("mp4 → http")
	}
	if ChooseEngine("https://cdn.example.com/archive.zip") != EngineHTTP {
		t.Fatal("zip → http")
	}
	if ChooseEngine("https://files.example.com/report.pdf") != EngineHTTP {
		t.Fatal("pdf → http")
	}
	news := "https://nongnghiepmoitruong.vn/video/nong-dan-tphcm-tv842567.html"
	if ChooseEngine(news) != EngineYTDLP {
		t.Fatal("news video html → ytdlp generic")
	}
}

func TestResolveDownloadURL(t *testing.T) {
	page := "https://www.youtube.com/watch?v=abc"
	cdn := "https://rr1---sn-abc.googlevideo.com/videoplayback?id=1"
	got := ResolveDownloadURL(cdn, page)
	if got != page {
		t.Fatalf("cdn+page → page, got %s", got)
	}
	if ResolveDownloadURL(page, "") != page {
		t.Fatal("site page stays")
	}
	direct := "https://cdn.example.com/a.mp4"
	if ResolveDownloadURL(direct, page) != direct {
		t.Fatal("real direct file should stay")
	}
}

func TestIsHTMLContentType(t *testing.T) {
	if !isHTMLContentType("text/html; charset=utf-8") {
		t.Fatal("expected html")
	}
	if isHTMLContentType("video/mp4") {
		t.Fatal("mp4 is not html")
	}
}
