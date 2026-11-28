package queue

import (
	"context"
	"testing"
	"time"

	"github.com/streamvault/desktop/internal/downloader"
)

type memStore struct {
	jobs map[string]downloader.Job
}

func (m *memStore) UpsertJob(job downloader.Job) error {
	if m.jobs == nil {
		m.jobs = map[string]downloader.Job{}
	}
	m.jobs[job.ID] = job
	return nil
}
func (m *memStore) ListJobs() ([]downloader.Job, error) {
	out := make([]downloader.Job, 0, len(m.jobs))
	for _, j := range m.jobs {
		out = append(out, j)
	}
	return out, nil
}
func (m *memStore) GetJob(id string) (downloader.Job, error) {
	return m.jobs[id], nil
}
func (m *memStore) DeleteJob(id string) error {
	delete(m.jobs, id)
	return nil
}

func TestScheduledJobsRespectDueTimeAndEntitlement(t *testing.T) {
	m := NewManager(nil, &memStore{}, t.TempDir(), 2, nil)
	future := time.Now().Add(time.Hour)
	if _, err := m.AddAt("https://example.com/future", &future); err != nil {
		t.Fatal(err)
	}
	due := time.Now().Add(-time.Minute)
	job, err := m.AddAt("https://example.com/due", &due)
	if err != nil {
		t.Fatal(err)
	}
	if m.nextQueuedLocked() != nil {
		t.Fatal("scheduled job selected without entitlement")
	}
	m.SetDownloadPolicy(2, true, 0, due)
	if m.nextQueuedLocked() != nil {
		t.Fatal("scheduled job selected after entitlement expiry")
	}
	m.SetDownloadPolicy(2, true, 0, future)
	if got := m.nextQueuedLocked(); got == nil || got.ID != job.ID {
		t.Fatalf("selected %v, want due job", got)
	}
	if err := m.Cancel(job.ID); err != nil {
		t.Fatal(err)
	}
	if m.nextQueuedLocked() != nil {
		t.Fatal("future job selected")
	}
}

func TestResumedJobWaitsForPreviousWorker(t *testing.T) {
	m := NewManager(nil, &memStore{}, t.TempDir(), 2, nil)
	job, err := m.Add("https://example.com/file")
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	m.jobs[job.ID].Status = downloader.StatusRunning
	m.cancels[job.ID] = cancel
	if err := m.Pause(job.ID); err != nil {
		t.Fatal(err)
	}
	if err := m.Resume(job.ID); err != nil {
		t.Fatal(err)
	}
	if ctx.Err() == nil || m.nextQueuedLocked() != nil {
		t.Fatal("resumed job started before the cancelled worker exited")
	}
	delete(m.cancels, job.ID)
	if got := m.nextQueuedLocked(); got == nil || got.ID != job.ID {
		t.Fatal("resumed job did not become eligible")
	}
}

func TestMaxConcurrentGate(t *testing.T) {
	m := NewManager(downloader.NewEngine(), &memStore{}, t.TempDir(), 2, nil)
	if m.MaxConcurrent() != 2 {
		t.Fatalf("want 2 got %d", m.MaxConcurrent())
	}
	m.SetDownloadPolicy(8, false, 0, time.Time{})
	if m.MaxConcurrent() != 8 {
		t.Fatalf("want 8 got %d", m.MaxConcurrent())
	}
}
