import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivateLicense,
  AddDownload,
  CancelDownload,
  CheckForUpdates,
  DeactivateLicense,
  GetAppInfo,
  GetLicenseState,
  GetSettings,
  ListDownloads,
  OpenDownloadFolder,
  OpenJobFolder,
  PauseDownload,
  RemoveDownload,
  ResumeDownload,
  SaveSettings,
} from "../wailsjs/go/app/App";
import { app, downloader, update } from "../wailsjs/go/models";
import { EventsOn } from "../wailsjs/runtime/runtime";
import { TitleBar } from "./TitleBar";

type Job = downloader.Job;
type LicenseState = app.LicenseState;
type Settings = app.Settings;
type UpdateResult = update.Result;

function formatBytes(n: number): string {
  if (!n || n < 0) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function formatEta(sec: number): string {
  if (!sec || sec <= 0) return "—";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  if (m > 60) {
    const h = Math.floor(m / 60);
    return `${h}h ${m % 60}m`;
  }
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function percent(job: Job): number {
  if (!job.totalBytes || job.totalBytes <= 0) return 0;
  return Math.min(100, Math.round((job.downloaded / job.totalBytes) * 100));
}

export default function App() {
  const [url, setUrl] = useState("");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [license, setLicense] = useState<LicenseState | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [version, setVersion] = useState("0.1.0");
  const [error, setError] = useState("");
  const [showLicense, setShowLicense] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [licenseKey, setLicenseKey] = useState("");
  const [updateInfo, setUpdateInfo] = useState<UpdateResult | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [list, lic, set, info] = await Promise.all([
        ListDownloads(),
        GetLicenseState(),
        GetSettings(),
        GetAppInfo(),
      ]);
      setJobs(list ?? []);
      setLicense(lic);
      setSettings(set);
      if (info?.version) setVersion(info.version);
    } catch (e) {
      setError(String(e));
    }
  }, []);

  useEffect(() => {
    refresh();
    const off = EventsOn("download:progress", (payload: { job: Job }) => {
      const job = payload?.job ?? (payload as unknown as Job);
      if (!job?.id) return;
      setJobs((prev) => {
        const idx = prev.findIndex((j) => j.id === job.id);
        if (idx < 0) return [job, ...prev];
        const next = [...prev];
        next[idx] = job;
        return next;
      });
    });
    return () => {
      if (typeof off === "function") off();
    };
  }, [refresh]);

  const sortedJobs = useMemo(() => {
    return [...jobs].sort((a, b) => {
      const at = new Date(a.createdAt as string).getTime();
      const bt = new Date(b.createdAt as string).getTime();
      return bt - at;
    });
  }, [jobs]);

  const tier = license?.entitlement?.tier ?? "free";
  const features = license?.entitlement?.features;
  const maxConcurrent = features?.maxConcurrent ?? 2;
  const activeCount = sortedJobs.filter(
    (j) => j.status === "running" || j.status === "queued"
  ).length;

  const sampleURL =
    "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4";

  async function startDownload(raw: string) {
    setError("");
    if (!raw.trim()) return;
    setBusy(true);
    try {
      await AddDownload(raw.trim());
      setUrl("");
      await refresh();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onAdd(e: FormEvent) {
    e.preventDefault();
    await startDownload(url);
  }

  async function onActivate() {
    setBusy(true);
    setError("");
    try {
      const state = await ActivateLicense(licenseKey.trim());
      setLicense(state);
      setShowLicense(false);
      setLicenseKey("");
      await refresh();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onDeactivate() {
    setBusy(true);
    try {
      const state = await DeactivateLicense();
      setLicense(state);
      await refresh();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onSaveSettings() {
    if (!settings) return;
    setBusy(true);
    try {
      await SaveSettings(settings);
      setShowSettings(false);
      await refresh();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onCheckUpdate() {
    setBusy(true);
    try {
      const res = await CheckForUpdates();
      setUpdateInfo(res);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app shell">
      <TitleBar
        subtitle={`v${version} · ${activeCount}/${maxConcurrent} active`}
        tier={tier}
        busy={busy}
        onFolder={() => OpenDownloadFolder()}
        onUpdates={onCheckUpdate}
        onSettings={() => setShowSettings(true)}
        onLicense={() => setShowLicense(true)}
      />

      <main className="main">
        <form className="composer" onSubmit={onAdd}>
          <div className="composer-field">
            <span className="composer-label">Site page or direct file URL</span>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="YouTube / TikTok / direct .mp4 .zip .pdf — multi-chunk HTTP"
              spellCheck={false}
              autoFocus
            />
          </div>
          <div className="composer-actions">
            <button
              className="btn btn-ghost"
              type="button"
              disabled={busy}
              onClick={() => startDownload(sampleURL)}
            >
              Try sample MP4
            </button>
            <button className="btn btn-primary" type="submit" disabled={busy || !url.trim()}>
              Add download
            </button>
          </div>
        </form>

        {error && <div className="banner error">{error}</div>}
        {updateInfo && (
          <div className={`banner ${updateInfo.updateAvailable ? "warn" : ""}`}>
            {updateInfo.updateAvailable
              ? `Update available: ${updateInfo.latestVersion}`
              : `You're on the latest build (${updateInfo.latestVersion})`}
          </div>
        )}
        {tier === "free" ? (
          <div className="banner">
            <span>
              Free plan · up to {maxConcurrent} concurrent. Unlock batch & convert with
              Pro.
            </span>
            <button className="btn btn-sm btn-primary" onClick={() => setShowLicense(true)}>
              Upgrade
            </button>
          </div>
        ) : (
          <div className="banner pro">
            {tier} active · {features?.maxConcurrent} concurrent
            {features?.batchDownload ? " · batch ready" : ""}
          </div>
        )}

        <div>
          <div className="list-head">
            <h2>Queue</h2>
            <span>
              {sortedJobs.length} item{sortedJobs.length === 1 ? "" : "s"}
            </span>
          </div>

          <section className="list">
            {sortedJobs.length === 0 && (
              <div className="empty">
                <p className="empty-title">
                  Paste any <span className="sticker">video</span> link
                </p>
                <p className="empty-copy">
                  YouTube / TikTok / Vimeo pages use yt-dlp under the hood. Direct
                  .mp4 links still work. DRM sites (Netflix…) stay blocked. Extension
                  can also send URLs via the desktop bridge.
                </p>
                <button
                  className="btn btn-primary"
                  style={{ marginTop: 16 }}
                  disabled={busy}
                  onClick={() => startDownload(sampleURL)}
                >
                  Download sample video
                </button>
              </div>
            )}

            {sortedJobs.map((job, index) => {
              const pct = percent(job);
              return (
                <article
                  className="job"
                  key={job.id}
                  style={{ animationDelay: `${100 + index * 40}ms` }}
                >
                  <div className="job-head">
                    <div>
                      <div className="job-title">
                        {job.fileName || "Preparing download…"}
                      </div>
                      <div className="job-url">{job.url}</div>
                    </div>
                    <div className={`status ${job.status}`}>
                      {job.status}
                      {(job as { engine?: string }).engine === "ytdlp" ? " · site" : ""}
                    </div>
                  </div>

                  <div className={`progress ${job.status === "running" ? "running" : ""}`}>
                    <span style={{ width: `${pct}%` }} />
                  </div>

                  <div className="stats">
                    <div className="stat">
                      <span className="stat-label">Size</span>
                      <span className="stat-value">
                        {formatBytes(job.downloaded)}
                        {job.totalBytes > 0 ? ` / ${formatBytes(job.totalBytes)}` : ""}
                      </span>
                    </div>
                    <div className="stat">
                      <span className="stat-label">Speed</span>
                      <span className="stat-value">{formatBytes(job.bytesPerSec)}/s</span>
                    </div>
                    <div className="stat">
                      <span className="stat-label">ETA</span>
                      <span className="stat-value">{formatEta(job.etaSeconds)}</span>
                    </div>
                    <div className="stat">
                      <span className="stat-label">Done</span>
                      <span className="stat-value">{pct}%</span>
                    </div>
                  </div>

                  {job.error && <div className="error-text">{job.error}</div>}

                  <div className="job-actions">
                    {(job.status === "running" || job.status === "queued") && (
                      <button className="btn btn-sm" onClick={() => PauseDownload(job.id)}>
                        Pause
                      </button>
                    )}
                    {(job.status === "paused" || job.status === "failed") && (
                      <button className="btn btn-sm" onClick={() => ResumeDownload(job.id)}>
                        Resume
                      </button>
                    )}
                    {job.status !== "completed" && job.status !== "cancelled" && (
                      <button className="btn btn-sm" onClick={() => CancelDownload(job.id)}>
                        Cancel
                      </button>
                    )}
                    <button className="btn btn-sm btn-ghost" onClick={() => OpenJobFolder(job.id)}>
                      Show folder
                    </button>
                    <button
                      className="btn btn-sm btn-danger"
                      onClick={async () => {
                        await RemoveDownload(job.id);
                        await refresh();
                      }}
                    >
                      Remove
                    </button>
                  </div>
                </article>
              );
            })}
          </section>
        </div>
      </main>

      {showLicense && (
        <div className="panel-backdrop" onClick={() => setShowLicense(false)}>
          <div className="panel" onClick={(e) => e.stopPropagation()}>
            <h2>License</h2>
            <p className="panel-copy">
              Activate Pro or Lifetime for higher concurrency, batch, and convert
              gates.
            </p>
            <div className="panel-meta">
              <div>
                Device <code>{license?.deviceId}</code>
              </div>
              <div>
                Plan <strong>{tier}</strong>
                {license?.offlineGrace ? " · offline grace" : ""}
              </div>
              {license?.tokenPresent && <div>Key {license.licenseKey || "••••"}</div>}
            </div>
            <label>
              License key
              <input
                value={licenseKey}
                onChange={(e) => setLicenseKey(e.target.value)}
                placeholder="SV-PRO-DEV-0001"
                spellCheck={false}
              />
            </label>
            <div className="panel-actions">
              {license?.tokenPresent && tier !== "free" && (
                <button className="btn" onClick={onDeactivate} disabled={busy}>
                  Deactivate
                </button>
              )}
              <button className="btn btn-ghost" onClick={() => setShowLicense(false)}>
                Close
              </button>
              <button
                className="btn btn-primary"
                onClick={onActivate}
                disabled={busy || !licenseKey.trim()}
              >
                Activate
              </button>
            </div>
          </div>
        </div>
      )}

      {showSettings && settings && (
        <div className="panel-backdrop" onClick={() => setShowSettings(false)}>
          <div className="panel" onClick={(e) => e.stopPropagation()}>
            <h2>Settings</h2>
            <p className="panel-copy">Local paths and service endpoints for this device.</p>
            <label>
              Download folder
              <input
                value={settings.downloadDir}
                onChange={(e) =>
                  setSettings(
                    app.Settings.createFrom({
                      ...settings,
                      downloadDir: e.target.value,
                    })
                  )
                }
              />
            </label>
            <label>
              License API URL
              <input
                value={settings.licenseApiUrl}
                onChange={(e) =>
                  setSettings(
                    app.Settings.createFrom({
                      ...settings,
                      licenseApiUrl: e.target.value,
                    })
                  )
                }
              />
            </label>
            <label>
              Update manifest URL
              <input
                value={settings.updateUrl}
                onChange={(e) =>
                  setSettings(
                    app.Settings.createFrom({
                      ...settings,
                      updateUrl: e.target.value,
                    })
                  )
                }
              />
            </label>
            <label>
              Max concurrent (cap {maxConcurrent})
              <input
                type="number"
                min={1}
                max={maxConcurrent}
                value={settings.maxConcurrent}
                onChange={(e) =>
                  setSettings(
                    app.Settings.createFrom({
                      ...settings,
                      maxConcurrent: Number(e.target.value) || 1,
                    })
                  )
                }
              />
            </label>
            <div className="panel-actions">
              <button className="btn btn-ghost" onClick={() => setShowSettings(false)}>
                Cancel
              </button>
              <button className="btn btn-ink" onClick={onSaveSettings} disabled={busy}>
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
