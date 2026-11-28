package downloader

import "time"

type Status string

const (
	StatusQueued    Status = "queued"
	StatusRunning   Status = "running"
	StatusPaused    Status = "paused"
	StatusCompleted Status = "completed"
	StatusFailed    Status = "failed"
	StatusCancelled Status = "cancelled"
)

type Job struct {
	ID            string     `json:"id"`
	URL           string     `json:"url"`
	FileName      string     `json:"fileName"`
	SavePath      string     `json:"savePath"`
	TempPath      string     `json:"tempPath"`
	Status        Status     `json:"status"`
	Engine        string     `json:"engine"`
	TotalBytes    int64      `json:"totalBytes"`
	Downloaded    int64      `json:"downloaded"`
	BytesPerSec   int64      `json:"bytesPerSec"`
	ETASeconds    int64      `json:"etaSeconds"`
	Error         string     `json:"error,omitempty"`
	SupportsRange bool       `json:"supportsRange"`
	ScheduledAt   *time.Time `json:"scheduledAt,omitempty"`
	CreatedAt     time.Time  `json:"createdAt"`
	UpdatedAt     time.Time  `json:"updatedAt"`
	CompletedAt   *time.Time `json:"completedAt,omitempty"`
}

type ProgressEvent struct {
	Job Job `json:"job"`
}
