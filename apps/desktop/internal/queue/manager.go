package queue

import (
	"context"
	"fmt"
	"path/filepath"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/streamvault/desktop/internal/downloader"
	"github.com/streamvault/desktop/internal/ytdlp"
)

type JobStore interface {
	UpsertJob(job downloader.Job) error
	ListJobs() ([]downloader.Job, error)
	GetJob(id string) (downloader.Job, error)
	DeleteJob(id string) error
}

type EventEmitter func(eventName string, data interface{})

type Manager struct {
	engine          *downloader.Engine
	dataDir         string
	store           JobStore
	emit            EventEmitter
	downloadDir     string
	maxConcurrent   int
	allowScheduled  bool
	scheduleUntil   time.Time
	speedLimitBytes int
	speedLimitUntil time.Time

	mu      sync.Mutex
	jobs    map[string]*downloader.Job
	cancels map[string]context.CancelFunc
	paused  map[string]bool
	running int
	wake    chan struct{}
	closed  bool
	wg      sync.WaitGroup
}

func NewManager(engine *downloader.Engine, store JobStore, downloadDir string, maxConcurrent int, emit EventEmitter) *Manager {
	return NewManagerWithDataDir(engine, store, downloadDir, "", maxConcurrent, emit)
}

func NewManagerWithDataDir(engine *downloader.Engine, store JobStore, downloadDir, dataDir string, maxConcurrent int, emit EventEmitter) *Manager {
	if maxConcurrent < 1 {
		maxConcurrent = 2
	}
	m := &Manager{
		engine:        engine,
		dataDir:       dataDir,
		store:         store,
		emit:          emit,
		downloadDir:   downloadDir,
		maxConcurrent: maxConcurrent,
		jobs:          make(map[string]*downloader.Job),
		cancels:       make(map[string]context.CancelFunc),
		paused:        make(map[string]bool),
		wake:          make(chan struct{}, 1),
	}
	return m
}

func (m *Manager) Start() {
	m.wg.Add(1)
	go m.loop()
}

func (m *Manager) Stop() {
	m.mu.Lock()
	m.closed = true
	for id, cancel := range m.cancels {
		cancel()
		delete(m.cancels, id)
	}
	m.mu.Unlock()
	m.signal()
	m.wg.Wait()
}

func (m *Manager) SetMaxConcurrent(n int) {
	m.mu.Lock()
	if n < 1 {
		n = 1
	}
	m.maxConcurrent = n
	m.mu.Unlock()
	m.signal()
}

func (m *Manager) MaxConcurrent() int {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.maxConcurrent
}

func (m *Manager) SetDownloadDir(dir string) {
	m.mu.Lock()
	m.downloadDir = dir
	m.mu.Unlock()
}

func (m *Manager) DownloadDir() string {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.downloadDir
}

func (m *Manager) LoadFromStore() error {
	jobs, err := m.store.ListJobs()
	if err != nil {
		return err
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	for i := range jobs {
		j := jobs[i]
		// Incomplete jobs become queued so user can resume
		if j.Status == downloader.StatusRunning || (j.Status == downloader.StatusQueued && j.ScheduledAt == nil) {
			j.Status = downloader.StatusPaused
			j.BytesPerSec = 0
			j.ETASeconds = 0
			m.paused[j.ID] = true
			_ = m.store.UpsertJob(j)
		}
		cp := j
		m.jobs[j.ID] = &cp
	}
	return nil
}

func (m *Manager) SetSpeedLimit(bytesPerSecond int, until time.Time) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.speedLimitBytes = bytesPerSecond
	m.speedLimitUntil = until
}

func (m *Manager) SetScheduledEnabled(enabled bool, until time.Time) {
	m.mu.Lock()
	m.allowScheduled = enabled
	m.scheduleUntil = until
	m.mu.Unlock()
	m.signal()
}

func (m *Manager) Add(url string) (downloader.Job, error) {
	return m.AddAt(url, nil)
}

func (m *Manager) AddAt(url string, scheduledAt *time.Time) (downloader.Job, error) {
	if url == "" {
		return downloader.Job{}, fmt.Errorf("url required")
	}
	now := time.Now()
	id := uuid.NewString()
	fileName := ""
	dir := m.DownloadDir()
	savePath := filepath.Join(dir, fmt.Sprintf("download-%s.bin", id[:8]))
	eng := downloader.ChooseEngine(url)
	job := downloader.Job{
		ID:          id,
		URL:         url,
		FileName:    fileName,
		SavePath:    savePath,
		TempPath:    savePath + ".part",
		Status:      downloader.StatusQueued,
		Engine:      eng,
		ScheduledAt: scheduledAt,
		CreatedAt:   now,
		UpdatedAt:   now,
	}
	m.mu.Lock()
	if err := m.store.UpsertJob(job); err != nil {
		m.mu.Unlock()
		return downloader.Job{}, err
	}
	saved := job
	m.jobs[id] = &saved
	m.mu.Unlock()
	m.emitProgress(job)
	m.signal()
	return job, nil
}

func (m *Manager) Pause(id string) error {
	m.mu.Lock()
	job, ok := m.jobs[id]
	if !ok {
		m.mu.Unlock()
		return fmt.Errorf("job not found")
	}
	m.paused[id] = true
	if cancel, ok := m.cancels[id]; ok {
		cancel()
	}
	if job.Status == downloader.StatusRunning || job.Status == downloader.StatusQueued {
		job.Status = downloader.StatusPaused
		job.BytesPerSec = 0
		job.ETASeconds = 0
		job.UpdatedAt = time.Now()
		cp := *job
		err := m.store.UpsertJob(cp)
		m.mu.Unlock()
		m.emitProgress(cp)
		return err
	}
	m.mu.Unlock()
	return nil
}

func (m *Manager) Resume(id string) error {
	m.mu.Lock()
	job, ok := m.jobs[id]
	if !ok {
		m.mu.Unlock()
		return fmt.Errorf("job not found")
	}
	delete(m.paused, id)
	if job.Status == downloader.StatusPaused || job.Status == downloader.StatusFailed {
		job.Status = downloader.StatusQueued
		job.Error = ""
		job.UpdatedAt = time.Now()
		cp := *job
		err := m.store.UpsertJob(cp)
		m.mu.Unlock()
		m.emitProgress(cp)
		m.signal()
		return err
	}
	m.mu.Unlock()
	return nil
}

func (m *Manager) Cancel(id string) error {
	m.mu.Lock()
	job, ok := m.jobs[id]
	if !ok {
		m.mu.Unlock()
		return fmt.Errorf("job not found")
	}
	if cancel, ok := m.cancels[id]; ok {
		cancel()
	}
	delete(m.paused, id)
	job.Status = downloader.StatusCancelled
	job.BytesPerSec = 0
	job.ETASeconds = 0
	job.UpdatedAt = time.Now()
	cp := *job
	err := m.store.UpsertJob(cp)
	m.mu.Unlock()
	m.emitProgress(cp)
	m.signal()
	return err
}

func (m *Manager) Remove(id string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if err := m.store.DeleteJob(id); err != nil {
		return err
	}
	if cancel := m.cancels[id]; cancel != nil {
		cancel()
	}
	delete(m.paused, id)
	delete(m.jobs, id)
	return nil
}

func (m *Manager) List() []downloader.Job {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make([]downloader.Job, 0, len(m.jobs))
	for _, j := range m.jobs {
		out = append(out, *j)
	}
	return out
}

func (m *Manager) Get(id string) (downloader.Job, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	j, ok := m.jobs[id]
	if !ok {
		return downloader.Job{}, fmt.Errorf("job not found")
	}
	return *j, nil
}

func (m *Manager) loop() {
	defer m.wg.Done()
	for {
		m.mu.Lock()
		if m.closed {
			m.mu.Unlock()
			return
		}
		for m.running < m.maxConcurrent {
			job := m.nextQueuedLocked()
			if job == nil {
				break
			}
			m.startJobLocked(job)
		}
		m.mu.Unlock()

		select {
		case <-m.wake:
		case <-time.After(2 * time.Second):
		}
	}
}

func (m *Manager) nextQueuedLocked() *downloader.Job {
	var oldest *downloader.Job
	now := time.Now()
	for _, j := range m.jobs {
		if j.Status != downloader.StatusQueued {
			continue
		}
		if j.ScheduledAt != nil && (!m.allowScheduled || (!m.scheduleUntil.IsZero() && !m.scheduleUntil.After(now)) || j.ScheduledAt.After(now)) {
			continue
		}
		if m.paused[j.ID] || m.cancels[j.ID] != nil {
			continue
		}
		if oldest == nil || j.CreatedAt.Before(oldest.CreatedAt) {
			oldest = j
		}
	}
	return oldest
}

func (m *Manager) startJobLocked(job *downloader.Job) {
	ctx, cancel := context.WithCancel(context.Background())
	if m.speedLimitUntil.IsZero() || m.speedLimitUntil.After(time.Now()) {
		ctx = downloader.WithSpeedLimit(ctx, m.speedLimitBytes)
	}
	m.cancels[job.ID] = cancel
	job.Status = downloader.StatusRunning
	job.UpdatedAt = time.Now()
	m.running++
	cp := *job
	_ = m.store.UpsertJob(cp)
	m.emitProgress(cp)

	id := job.ID
	eng := job.Engine
	m.wg.Add(1)
	go func() {
		defer m.wg.Done()
		defer cancel()
		worker := cp
		onProgress := func(updated downloader.Job) {
			m.mu.Lock()
			if cur, ok := m.jobs[id]; ok && ctx.Err() == nil {
				*cur = updated
				if cur.Status != downloader.StatusPaused && cur.Status != downloader.StatusCancelled {
					cur.Status = downloader.StatusRunning
				}
				snap := *cur
				_ = m.store.UpsertJob(snap)
				m.mu.Unlock()
				m.emitProgress(snap)
				return
			}
			m.mu.Unlock()
		}

		var err error
		if eng == downloader.EngineYTDLP {
			err = m.runYTDLP(ctx, &worker, onProgress)
		} else {
			err = m.engine.Download(ctx, &worker, onProgress)
		}

		m.mu.Lock()
		delete(m.cancels, id)
		m.running--
		cur, ok := m.jobs[id]
		if !ok {
			m.mu.Unlock()
			m.signal()
			return
		}
		if ctx.Err() != nil && cur.Status != downloader.StatusRunning {
			// A pause, resume or cancellation already owns the job state.
		} else if m.paused[id] || m.closed {
			cur.Status = downloader.StatusPaused
			cur.BytesPerSec = 0
			cur.ETASeconds = 0
			cur.UpdatedAt = time.Now()
		} else if err != nil {
			if cur.Status != downloader.StatusCancelled && cur.Status != downloader.StatusPaused {
				cur.Status = downloader.StatusFailed
				cur.Error = err.Error()
				cur.BytesPerSec = 0
				cur.ETASeconds = 0
				cur.UpdatedAt = time.Now()
			}
		} else {
			*cur = worker
			cur.Status = downloader.StatusCompleted
			now := time.Now()
			cur.CompletedAt = &now
			cur.UpdatedAt = now
			cur.BytesPerSec = 0
			cur.ETASeconds = 0
			cur.Error = ""
		}
		snap := *cur
		_ = m.store.UpsertJob(snap)
		m.mu.Unlock()
		m.emitProgress(snap)
		m.signal()
	}()
}

func (m *Manager) runYTDLP(ctx context.Context, job *downloader.Job, onProgress downloader.ProgressFunc) error {
	bin, err := ytdlp.FindOrInstall(ctx, m.dataDir)
	if err != nil {
		return fmt.Errorf("yt-dlp required for site downloads: %w", err)
	}
	job.FileName = "Resolving with yt-dlp…"
	runner := &ytdlp.Runner{BinPath: bin, DataDir: m.dataDir}
	return runner.Download(ctx, job, m.DownloadDir(), onProgress)
}

func (m *Manager) signal() {
	select {
	case m.wake <- struct{}{}:
	default:
	}
}

func (m *Manager) emitProgress(job downloader.Job) {
	if m.emit != nil {
		m.emit("download:progress", downloader.ProgressEvent{Job: job})
	}
}
