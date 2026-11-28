package app

import (
	"testing"

	"github.com/streamvault/desktop/internal/license"
	"github.com/streamvault/desktop/internal/queue"
	"github.com/streamvault/desktop/internal/store"
)

func TestConcurrentPreferenceSurvivesRestartAndPlanChanges(t *testing.T) {
	dir := t.TempDir()
	st, err := store.Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	a := &App{store: st}
	a.entitlement.Features = license.DefaultFeatures(license.TierPro)
	a.queue = queue.NewManager(nil, st, dir, a.maxConcurrent(), nil)
	if err := a.SaveSettings(Settings{MaxConcurrent: 4}); err != nil {
		st.Close()
		t.Fatal(err)
	}
	if err := st.Close(); err != nil {
		t.Fatal(err)
	}
	st, err = store.Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	a.store = st
	a.entitlement.Features = license.DefaultFeatures(license.TierFree)
	if got := a.maxConcurrent(); got != 2 {
		t.Fatalf("free plan limit = %d, want 2", got)
	}
	if err := a.SaveSettings(Settings{MaxConcurrent: 2}); err != nil {
		t.Fatal(err)
	}
	a.entitlement.Features = license.DefaultFeatures(license.TierPro)
	if got := a.maxConcurrent(); got != 4 {
		t.Fatalf("restored preference = %d, want 4", got)
	}
}
