package downloader

import (
	"context"
	"sync"
	"time"
)

const MaxSpeedLimitKiB = 1024 * 1024

type speedLimitKey struct{}

type speedLimiter struct {
	bytesPerSecond int
	mu             sync.Mutex
	next           time.Time
}

// WithSpeedLimit scopes one limiter to a job, including all of its HTTP ranges.
func WithSpeedLimit(ctx context.Context, bytesPerSecond int) context.Context {
	if bytesPerSecond <= 0 {
		return ctx
	}
	return context.WithValue(ctx, speedLimitKey{}, &speedLimiter{bytesPerSecond: bytesPerSecond})
}

func SpeedLimit(ctx context.Context) int {
	if limiter, _ := ctx.Value(speedLimitKey{}).(*speedLimiter); limiter != nil {
		return limiter.bytesPerSecond
	}
	return 0
}

func rateBuffer(ctx context.Context, buffer []byte) []byte {
	if rate := SpeedLimit(ctx); rate > 0 {
		return buffer[:min(len(buffer), max(1, rate/4))]
	}
	return buffer
}

func waitForBytes(ctx context.Context, bytes int) error {
	limiter, _ := ctx.Value(speedLimitKey{}).(*speedLimiter)
	if limiter == nil {
		return nil
	}
	limiter.mu.Lock()
	now := time.Now()
	if limiter.next.Before(now) {
		limiter.next = now
	}
	limiter.next = limiter.next.Add(time.Duration(bytes) * time.Second / time.Duration(limiter.bytesPerSecond))
	delay := limiter.next.Sub(now)
	limiter.mu.Unlock()

	timer := time.NewTimer(delay)
	defer timer.Stop()
	select {
	case <-timer.C:
		return ctx.Err()
	case <-ctx.Done():
		return ctx.Err()
	}
}
