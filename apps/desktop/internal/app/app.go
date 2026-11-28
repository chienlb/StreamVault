package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	goruntime "runtime"
	"strconv"
	"strings"
	"time"

	"github.com/streamvault/desktop/internal/bridge"
	"github.com/streamvault/desktop/internal/downloader"
	"github.com/streamvault/desktop/internal/license"
	"github.com/streamvault/desktop/internal/queue"
	"github.com/streamvault/desktop/internal/store"
	"github.com/streamvault/desktop/internal/update"
	wailsruntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

type App struct {
	ctx         context.Context
	store       *store.Store
	engine      *downloader.Engine
	queue       *queue.Manager
	license     *license.Client
	entitlement license.Entitlement
	token       string
	licenseKey  string
	dataDir     string
	bridge      *bridge.Server
}

type Settings struct {
	DownloadDir   string `json:"downloadDir"`
	LicenseAPIURL string `json:"licenseApiUrl"`
	UpdateURL     string `json:"updateUrl"`
	MaxConcurrent int    `json:"maxConcurrent"`
	SpeedLimitKiB int    `json:"speedLimitKiB"`
}

type LicenseState struct {
	Activated    bool                `json:"activated"`
	LicenseKey   string              `json:"licenseKey"`
	TokenPresent bool                `json:"tokenPresent"`
	Entitlement  license.Entitlement `json:"entitlement"`
	DeviceID     string              `json:"deviceId"`
	OfflineGrace bool                `json:"offlineGrace"`
}

func New() (*App, error) {
	dataDir, err := store.DefaultDataDir()
	if err != nil {
		return nil, err
	}
	st, err := store.Open(dataDir)
	if err != nil {
		return nil, err
	}
	dlDir := st.GetSetting("downloadDir", "")
	if dlDir == "" {
		dlDir, err = store.DefaultDownloadDir()
		if err != nil {
			_ = st.Close()
			return nil, err
		}
		_ = st.SetSetting("downloadDir", dlDir)
	}
	apiURL := st.GetSetting("licenseApiUrl", "http://localhost:3100")
	a := &App{
		store:   st,
		engine:  downloader.NewEngine(),
		license: license.NewClient(apiURL),
		dataDir: dataDir,
	}
	a.entitlement = license.FreeEntitlement(a.license.DeviceID)
	a.queue = queue.NewManagerWithDataDir(a.engine, st, dlDir, dataDir, a.entitlement.Features.MaxConcurrent, a.emit)
	return a, nil
}

func (a *App) Startup(ctx context.Context) {
	a.ctx = ctx
	_ = a.queue.LoadFromStore()
	a.restoreLicense()
	a.applyQueueEntitlement()
	a.queue.Start()
	a.bridge = bridge.New(bridge.DefaultAddr, a)
	if err := a.bridge.Start(); err != nil {
		// Non-fatal: desktop still works without extension bridge
		a.emit("bridge:error", map[string]string{"message": err.Error()})
	} else {
		a.emit("bridge:ready", map[string]string{"addr": a.bridge.Addr()})
	}
}

func (a *App) Shutdown(ctx context.Context) {
	if a.bridge != nil {
		_ = a.bridge.Stop(ctx)
	}
	if a.queue != nil {
		a.queue.Stop()
	}
	if a.store != nil {
		_ = a.store.Close()
	}
}

func (a *App) GetBridgeInfo() map[string]string {
	addr := bridge.DefaultAddr
	if a.bridge != nil {
		addr = a.bridge.Addr()
	}
	return map[string]string{
		"addr":   addr,
		"health": "http://" + addr + "/health",
		"addUrl": "http://" + addr + "/api/downloads",
		"status": "listening",
	}
}

func (a *App) emit(event string, data interface{}) {
	if a.ctx != nil {
		wailsruntime.EventsEmit(a.ctx, event, data)
	}
}

func (a *App) restoreLicense() {
	cache, err := a.store.GetLicenseCache()
	if err != nil || cache.Token == "" {
		return
	}
	a.token = cache.Token
	a.licenseKey = cache.LicenseKey
	ent, err := a.license.Validate(cache.Token)
	if err != nil {
		// Offline grace: use cached entitlement for 72h
		if errors.Is(err, license.ErrUnavailable) && cache.EntitlementJSON != "" && time.Since(cache.UpdatedAt) < 72*time.Hour {
			var e license.Entitlement
			if json.Unmarshal([]byte(cache.EntitlementJSON), &e) == nil && entitlementCurrent(e) {
				a.entitlement = e
				return
			}
		}
		a.entitlement = license.FreeEntitlement(a.license.DeviceID)
		a.token = ""
		return
	}
	a.entitlement = ent
	_ = a.store.SaveLicenseCache(a.licenseKey, a.token, ent)
}

// --- Wails-bound methods ---

func entitlementCurrent(ent license.Entitlement) bool {
	if ent.ExpiresAt == nil {
		return true
	}
	expires, err := time.Parse(time.RFC3339, *ent.ExpiresAt)
	return err == nil && expires.After(time.Now())
}

func (a *App) applyQueueEntitlement() {
	a.queue.SetMaxConcurrent(a.maxConcurrent())
	var deadline time.Time
	if a.entitlement.ExpiresAt != nil {
		deadline, _ = time.Parse(time.RFC3339, *a.entitlement.ExpiresAt)
	}
	a.queue.SetScheduledEnabled(a.CanUseProFeature("schedule"), deadline)
	a.queue.SetSpeedLimit(a.speedLimitKiB()*1024, deadline)
}

func (a *App) maxConcurrent() int {
	cap := max(1, a.entitlement.Features.MaxConcurrent)
	preferred, err := strconv.Atoi(a.store.GetSetting("maxConcurrent", ""))
	if err == nil && preferred > 0 {
		return min(cap, preferred)
	}
	return cap
}

func (a *App) speedLimitKiB() int {
	if !a.CanUseProFeature("speedLimit") {
		return 0
	}
	value, err := strconv.Atoi(a.store.GetSetting("speedLimitKiB", ""))
	if err != nil || value < 0 || value > downloader.MaxSpeedLimitKiB {
		return 0
	}
	return value
}

func (a *App) GetSettings() Settings {
	return Settings{
		DownloadDir:   a.store.GetSetting("downloadDir", a.queue.DownloadDir()),
		LicenseAPIURL: a.store.GetSetting("licenseApiUrl", "http://localhost:3100"),
		UpdateURL:     update.ManifestURL(a.store.GetSetting("updateUrl", "")),
		MaxConcurrent: a.maxConcurrent(),
		SpeedLimitKiB: a.speedLimitKiB(),
	}
}

func (a *App) SaveSettings(s Settings) error {
	if s.SpeedLimitKiB < 0 || s.SpeedLimitKiB > downloader.MaxSpeedLimitKiB {
		return fmt.Errorf("speed limit must be between 0 and %d KiB/s", downloader.MaxSpeedLimitKiB)
	}
	if s.SpeedLimitKiB != 0 && !a.CanUseProFeature("speedLimit") {
		return fmt.Errorf("speed limits require an eligible license")
	}
	if s.DownloadDir != "" {
		if err := os.MkdirAll(s.DownloadDir, 0o755); err != nil {
			return err
		}
		_ = a.store.SetSetting("downloadDir", s.DownloadDir)
		a.queue.SetDownloadDir(s.DownloadDir)
	}
	if s.LicenseAPIURL != "" {
		_ = a.store.SetSetting("licenseApiUrl", s.LicenseAPIURL)
		a.license.BaseURL = s.LicenseAPIURL
	}
	if err := a.store.SetSetting("updateUrl", strings.TrimSpace(s.UpdateURL)); err != nil {
		return err
	}
	if s.MaxConcurrent != a.maxConcurrent() {
		cap := max(1, a.entitlement.Features.MaxConcurrent)
		preferred := ""
		if s.MaxConcurrent > 0 && s.MaxConcurrent < cap {
			preferred = strconv.Itoa(s.MaxConcurrent)
		}
		if err := a.store.SetSetting("maxConcurrent", preferred); err != nil {
			return err
		}
	}
	if a.CanUseProFeature("speedLimit") && s.SpeedLimitKiB != a.speedLimitKiB() {
		if err := a.store.SetSetting("speedLimitKiB", strconv.Itoa(s.SpeedLimitKiB)); err != nil {
			return err
		}
	}
	a.applyQueueEntitlement()
	return nil
}

func (a *App) AddDownload(url string) (downloader.Job, error) {
	url = strings.TrimSpace(url)
	if err := downloader.ValidateURL(url); err != nil {
		return downloader.Job{}, err
	}
	return a.queue.Add(url)
}

func (a *App) ListDownloads() []downloader.Job {
	return a.queue.List()
}

func (a *App) PauseDownload(id string) error {
	return a.queue.Pause(id)
}

func (a *App) ResumeDownload(id string) error {
	return a.queue.Resume(id)
}

func (a *App) CancelDownload(id string) error {
	return a.queue.Cancel(id)
}

func (a *App) RemoveDownload(id string) error {
	return a.queue.Remove(id)
}

func (a *App) OpenDownloadFolder() error {
	dir := a.queue.DownloadDir()
	return openPath(dir)
}

func (a *App) OpenJobFolder(id string) error {
	job, err := a.queue.Get(id)
	if err != nil {
		return err
	}
	path := job.SavePath
	if st, err := os.Stat(path); err == nil && st.IsDir() {
		return openPath(path)
	}
	return openPath(filepath.Dir(path))
}

func (a *App) GetLicenseState() LicenseState {
	grace := false
	if cache, err := a.store.GetLicenseCache(); err == nil && cache.Token != "" {
		// Startup validates live; if cache is old while still entitled, UI can hint grace.
		if a.entitlement.Tier != license.TierFree && time.Since(cache.UpdatedAt) > 24*time.Hour {
			grace = true
		}
	}
	return LicenseState{
		Activated:    a.entitlement.Tier != license.TierFree,
		LicenseKey:   maskKey(a.licenseKey),
		TokenPresent: a.token != "",
		Entitlement:  a.entitlement,
		DeviceID:     a.license.DeviceID,
		OfflineGrace: grace,
	}
}

func (a *App) ActivateLicense(key string) (LicenseState, error) {
	token, ent, err := a.license.Activate(key, update.AppVersion)
	if err != nil {
		return a.GetLicenseState(), err
	}
	a.token = token
	a.licenseKey = key
	a.entitlement = ent
	_ = a.store.SaveLicenseCache(key, token, ent)
	a.applyQueueEntitlement()
	return a.GetLicenseState(), nil
}

func (a *App) DeactivateLicense() (LicenseState, error) {
	if a.token != "" {
		_ = a.license.Deactivate(a.token)
	}
	a.token = ""
	a.licenseKey = ""
	a.entitlement = license.FreeEntitlement(a.license.DeviceID)
	_ = a.store.ClearLicenseCache()
	a.applyQueueEntitlement()
	return a.GetLicenseState(), nil
}

func (a *App) CheckForUpdates() (update.Result, error) {
	url := a.store.GetSetting("updateUrl", "")
	return update.Check(url)
}

func (a *App) GetAppInfo() map[string]string {
	return map[string]string{
		"name":    "StreamVault",
		"version": update.AppVersion,
		"dataDir": a.dataDir,
		"os":      goruntime.GOOS,
	}
}

func (a *App) CanUseProFeature(feature string) bool {
	if !entitlementCurrent(a.entitlement) {
		return false
	}
	f := a.entitlement.Features
	switch feature {
	case "batchDownload":
		return f.BatchDownload
	case "convert":
		return f.Convert
	case "speedLimit":
		return f.SpeedLimit
	case "schedule":
		return f.Schedule
	case "urlListImport":
		return f.URLListImport
	default:
		return false
	}
}

func maskKey(key string) string {
	if len(key) <= 8 {
		return key
	}
	return key[:4] + "••••" + key[len(key)-4:]
}

func openPath(path string) error {
	var cmd *exec.Cmd
	switch goruntime.GOOS {
	case "windows":
		cmd = exec.Command("explorer", path)
	case "darwin":
		cmd = exec.Command("open", path)
	default:
		cmd = exec.Command("xdg-open", path)
	}
	return cmd.Start()
}
