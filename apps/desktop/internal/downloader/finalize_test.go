package downloader

import (
	"os"
	"path/filepath"
	"testing"
)

func TestFinalizeKeepsExistingFile(t *testing.T) {
	dir := t.TempDir()
	dest := filepath.Join(dir, "movie.mp4")
	part := filepath.Join(dir, "unique.part")
	if err := os.WriteFile(dest, []byte("original"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(part, []byte("new"), 0o600); err != nil {
		t.Fatal(err)
	}
	job := Job{SavePath: dest, TempPath: part}
	if err := NewEngine().finalize(&job); err != nil {
		t.Fatal(err)
	}
	if job.FileName != "movie (1).mp4" {
		t.Fatalf("file name = %s", job.FileName)
	}
	old, err := os.ReadFile(dest)
	if err != nil || string(old) != "original" {
		t.Fatalf("previous file = %q, %v", old, err)
	}
	got, err := os.ReadFile(job.SavePath)
	if err != nil || string(got) != "new" {
		t.Fatalf("new file = %q, %v", got, err)
	}
}
