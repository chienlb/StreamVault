package ytdlp

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestLatestGalleryDLWindowsAsset(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Accept") != "application/json" {
			t.Errorf("Accept header = %q, want application/json", r.Header.Get("Accept"))
		}
		_, _ = w.Write([]byte(`{"assets":[{"name":"gallery-dl.exe","browser_download_url":"https://codeberg.org/mikf/gallery-dl/releases/download/v1/gallery-dl.exe"}]}`))
	}))
	defer srv.Close()

	got, err := latestGalleryDLWindowsAsset(context.Background(), srv.Client(), srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	want := "https://codeberg.org/mikf/gallery-dl/releases/download/v1/gallery-dl.exe"
	if got != want {
		t.Fatalf("download URL = %q, want %q", got, want)
	}
}

func TestLatestGalleryDLWindowsAssetRejectsUntrustedURL(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"assets":[{"name":"gallery-dl.exe","browser_download_url":"https://example.com/gallery-dl.exe"}]}`))
	}))
	defer srv.Close()

	_, err := latestGalleryDLWindowsAsset(context.Background(), srv.Client(), srv.URL)
	if err == nil || !strings.Contains(err.Error(), "invalid Windows download URL") {
		t.Fatalf("error = %v, want invalid Windows download URL", err)
	}
}

func TestDownloadedPhotoFilesCountsNestedFilesAndBytes(t *testing.T) {
	root := t.TempDir()
	nested := filepath.Join(root, "post")
	if err := os.Mkdir(nested, 0o755); err != nil {
		t.Fatal(err)
	}
	for name, content := range map[string]string{
		"first.jpg":                         "image",
		filepath.Join("post", "second.png"): "photo-data",
	} {
		if err := os.WriteFile(filepath.Join(root, name), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	files, totalBytes, err := downloadedPhotoFiles(root)
	if err != nil {
		t.Fatal(err)
	}
	if len(files) != 2 {
		t.Fatalf("found %d photo files, want 2", len(files))
	}
	if totalBytes != int64(len("image")+len("photo-data")) {
		t.Fatalf("total bytes = %d, want %d", totalBytes, len("image")+len("photo-data"))
	}
}
