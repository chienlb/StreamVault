package downloader

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"
)

func TestDownloadRateSharedAcrossRanges(t *testing.T) {
	ctx := WithSpeedLimit(context.Background(), 1024)
	start := time.Now()
	var workers sync.WaitGroup
	for range 2 {
		workers.Go(func() {
			if err := waitForBytes(ctx, 128); err != nil {
				t.Error(err)
			}
		})
	}
	workers.Wait()
	if time.Since(start) < 240*time.Millisecond {
		t.Fatal("parallel reads exceeded their combined limit")
	}
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	if err := waitForBytes(cancelled, 1024); !errors.Is(err, context.Canceled) {
		t.Fatalf("expected cancellation, got %v", err)
	}
}
