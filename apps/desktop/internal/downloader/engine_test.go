package downloader

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestHTTPDownloadAppliesSpeedLimit(t *testing.T) {
	payload := make([]byte, 16*1024)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("Content-Length", "16384")
		if r.Method != http.MethodHead {
			_, _ = w.Write(payload)
		}
	}))
	defer srv.Close()
	dest := filepath.Join(t.TempDir(), "file.bin")
	job := &Job{URL: srv.URL + "/file.bin", SavePath: dest}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	start := time.Now()
	if err := NewEngine().Download(WithSpeedLimit(ctx, 32*1024), job, nil); err != nil {
		t.Fatal(err)
	}
	if time.Since(start) < 480*time.Millisecond {
		t.Fatal("HTTP transfer exceeded its configured cap")
	}
	if info, err := os.Stat(dest); err != nil || info.Size() != int64(len(payload)) {
		t.Fatalf("downloaded file = %v, %v", info, err)
	}
}

func TestDownloadResume(t *testing.T) {
	payload := make([]byte, 64*1024)
	for i := range payload {
		payload[i] = byte(i % 251)
	}

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodHead {
			w.Header().Set("Accept-Ranges", "bytes")
			w.Header().Set("Content-Length", "65536")
			w.WriteHeader(http.StatusOK)
			return
		}
		rangeH := r.Header.Get("Range")
		if rangeH == "bytes=1024-" {
			w.Header().Set("Content-Range", "bytes 1024-65535/65536")
			w.WriteHeader(http.StatusPartialContent)
			_, _ = w.Write(payload[1024:])
			return
		}
		w.Header().Set("Accept-Ranges", "bytes")
		w.Header().Set("Content-Length", "65536")
		_, _ = w.Write(payload)
	}))
	defer srv.Close()

	dir := t.TempDir()
	save := filepath.Join(dir, "file.bin")
	temp := save + ".part"
	if err := os.WriteFile(temp, payload[:1024], 0o644); err != nil {
		t.Fatal(err)
	}

	eng := NewEngine()
	job := &Job{
		ID:       "t1",
		URL:      srv.URL + "/file.bin",
		FileName: "file.bin",
		SavePath: save,
		TempPath: temp,
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := eng.Download(ctx, job, nil); err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(save)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != len(payload) {
		t.Fatalf("size %d want %d", len(got), len(payload))
	}
	for i := range payload {
		if got[i] != payload[i] {
			t.Fatalf("byte mismatch at %d", i)
		}
	}
}

func TestDownloadFull(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Disposition", `attachment; filename="hello.txt"`)
		_, _ = io.WriteString(w, "hello-world")
	}))
	defer srv.Close()

	dir := t.TempDir()
	save := filepath.Join(dir, "out.bin")
	eng := NewEngine()
	job := &Job{ID: "t2", URL: srv.URL, SavePath: save, TempPath: save + ".part"}
	if err := eng.Download(context.Background(), job, nil); err != nil {
		t.Fatal(err)
	}
	if job.FileName != "hello.txt" {
		t.Fatalf("filename %q", job.FileName)
	}
}

func TestDownloadRejectsTruncatedResponse(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("Accept-Ranges", "bytes")
		w.Header().Set("Content-Length", "1024")
		if r.Method == http.MethodHead {
			return
		}
		_, _ = w.Write(make([]byte, 512))
	}))
	defer srv.Close()

	job := &Job{
		URL:      srv.URL + "/file.bin",
		SavePath: filepath.Join(t.TempDir(), "file.bin"),
	}
	err := NewEngine().Download(context.Background(), job, nil)
	if err == nil {
		t.Fatal("truncated download was reported as successful")
	}
	if _, statErr := os.Stat(job.SavePath); statErr == nil {
		t.Fatal("truncated download finalized as a completed file")
	}
}

func TestMultipartRejectsServerIgnoringRange(t *testing.T) {
	payload := make([]byte, 2*1024*1024)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("Content-Length", "2097152")
		if r.Method == http.MethodHead {
			w.Header().Set("Accept-Ranges", "bytes")
			return
		}
		_, _ = w.Write(payload)
	}))
	defer srv.Close()

	job := &Job{
		URL:           srv.URL + "/file.bin",
		SavePath:      filepath.Join(t.TempDir(), "file.bin"),
		TempPath:      filepath.Join(t.TempDir(), "file.part"),
		SupportsRange: true,
		TotalBytes:    int64(len(payload)),
	}
	err := NewEngine().downloadMultipart(context.Background(), job, nil)
	if err == nil {
		t.Fatal("multipart download accepted HTTP 200 instead of HTTP 206")
	}
}
