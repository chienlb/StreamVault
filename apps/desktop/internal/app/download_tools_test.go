package app

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/streamvault/desktop/internal/downloader"
	"github.com/streamvault/desktop/internal/license"
	"github.com/streamvault/desktop/internal/queue"
	"github.com/streamvault/desktop/internal/store"
)

func TestImportURLList(t *testing.T) {
	app := &App{}
	existing := "https://example.com/a"
	input := "\ufeff# saved links\r\nhttps://example.com/b\r\nhttps://example.com/a\r\n"
	if _, err := app.ImportURLList(existing, input); err == nil {
		t.Fatal("free import was accepted")
	}
	app.entitlement.Features = license.DefaultFeatures(license.TierPro)
	got, err := app.ImportURLList(existing, input)
	if err != nil || len(got) != 2 || got[0] != existing || got[1] != "https://example.com/b" {
		t.Fatalf("import = %v, error = %v", got, err)
	}
	if _, err := app.ImportURLList(existing, "invalid"); err == nil {
		t.Fatal("invalid line was accepted")
	}
	if _, err := app.ImportURLList(existing, strings.Repeat(" ", 128*1024)); err == nil {
		t.Fatal("oversized import was accepted")
	}
}

func TestBatchAndSchedulePersist(t *testing.T) {
	dir := t.TempDir()
	st, err := store.Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	a := &App{store: st, queue: queue.NewManager(nil, st, dir, 2, nil)}
	urls := []string{"https://example.com/a.txt", "https://example.com/b.txt"}
	when := time.Now().Add(time.Hour).UTC().Truncate(time.Second)
	if _, err := a.AddBatch(urls, ""); err == nil {
		t.Fatal("free batch was accepted")
	}
	if _, err := a.AddBatch(urls[:1], when.Format(time.RFC3339)); err == nil {
		t.Fatal("free schedule was accepted")
	}
	a.entitlement.Features = license.DefaultFeatures(license.TierPro)
	if _, err := a.AddBatch([]string{urls[0], "invalid"}, ""); err == nil || len(a.queue.List()) != 0 {
		t.Fatal("invalid batch changed the queue")
	}
	result, err := a.AddBatch(urls, when.Format(time.RFC3339))
	if err != nil || result.Added != 2 || len(result.Failed) != 0 {
		t.Fatalf("batch = %+v, %v", result, err)
	}
	restarted := queue.NewManager(nil, st, dir, 2, nil)
	if err := restarted.LoadFromStore(); err != nil {
		t.Fatal(err)
	}
	jobs := restarted.List()
	if len(jobs) != 2 {
		t.Fatalf("restored %d jobs, want 2", len(jobs))
	}
	for _, job := range jobs {
		if job.Status != downloader.StatusQueued || job.ScheduledAt == nil || !job.ScheduledAt.Equal(when) {
			t.Fatalf("schedule did not survive restart: %+v", job)
		}
	}
}

func TestConvertDownloadWithFFmpeg(t *testing.T) {
	binary, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("ffmpeg is unavailable")
	}
	dir := t.TempDir()
	st, err := store.Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	source := filepath.Join(dir, "input.mkv")
	cmd := exec.Command(binary, "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=32x32:rate=5", "-f", "lavfi", "-i", "sine=duration=0.3", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-shortest", source)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("generate input: %v %s", err, out)
	}
	job := downloader.Job{ID: "fixture", Status: downloader.StatusCompleted, SavePath: source, CreatedAt: time.Now(), UpdatedAt: time.Now()}
	if err := st.UpsertJob(job); err != nil {
		t.Fatal(err)
	}
	a := &App{store: st, dataDir: dir, queue: queue.NewManager(nil, st, dir, 2, nil)}
	if err := a.queue.LoadFromStore(); err != nil {
		t.Fatal(err)
	}
	if _, err := a.ConvertDownload(job.ID, "mp3"); err == nil {
		t.Fatal("free conversion was accepted")
	}
	a.entitlement.Features = license.DefaultFeatures(license.TierPro)
	for _, format := range []string{"mp3", "mp4", "mkv"} {
		target, err := a.ConvertDownload(job.ID, format)
		if err != nil {
			t.Fatalf("%s: %v", format, err)
		}
		if info, err := os.Stat(target); err != nil || info.Size() == 0 {
			t.Fatalf("missing %s conversion: %v", format, err)
		}
	}
	if _, err := a.ConvertDownload(job.ID, "mp3"); err == nil || !strings.Contains(err.Error(), "could not save") {
		t.Fatalf("existing conversion was overwritten or unexpected error: %v", err)
	}
}
