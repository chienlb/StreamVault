package queue

import (
	"testing"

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

func TestMaxConcurrentGate(t *testing.T) {
	m := NewManager(downloader.NewEngine(), &memStore{}, t.TempDir(), 2, nil)
	if m.MaxConcurrent() != 2 {
		t.Fatalf("want 2 got %d", m.MaxConcurrent())
	}
	m.SetMaxConcurrent(8)
	if m.MaxConcurrent() != 8 {
		t.Fatalf("want 8 got %d", m.MaxConcurrent())
	}
}