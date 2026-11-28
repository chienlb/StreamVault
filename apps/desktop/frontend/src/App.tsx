import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivateLicense,
  AddBatch,
  AddDownload,
  ConvertDownload,
  CancelDownload,
  CheckForUpdates,
  DeactivateLicense,
  GetAppInfo,
  GetLicenseState,
  GetSettings,
  ImportURLList,
  ListDownloads,
  OpenDownloadFolder,
  OpenJobFolder,
  PauseDownload,
  RemoveDownload,
  ResumeDownload,
  SaveSettings,
} from "../wailsjs/go/app/App";
import { app, downloader, update } from "../wailsjs/go/models";
import { BrowserOpenURL, EventsOn } from "../wailsjs/runtime/runtime";
import { SpeedChart, type SpeedSample } from "./SpeedChart";
import { TitleBar } from "./TitleBar";

const SPEED_HISTORY = 48;

type Job = downloader.Job;
type LicenseState = app.LicenseState;
type Settings = app.Settings;
type UpdateResult = update.Result;
type Tab = "queue" | "history";

const ACTIVE_STATUSES = new Set(["running", "queued", "paused"]);
const HISTORY_STATUSES = new Set(["completed", "failed", "cancelled"]);

function formatWhen(value: unknown): string {
  if (!value) return "";
  const d = new Date(value as string);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function statusLabel(status: string): string {
  switch (status) {
    case "running":
      return "Downloading";
    case "queued":
      return "Queued";
    case "paused":
      return "Paused";
    case "completed":
      return "Completed";
    case "failed":
      return "Failed";
    case "cancelled":
      return "Cancelled";
    default:
      return status;
  }
}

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
  const [showBatch, setShowBatch] = useState(false);
  const [batchURLs, setBatchURLs] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [conversion, setConversion] = useState("");
  const [notice, setNotice] = useState("");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [license, setLicense] = useState<LicenseState | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [savedMaxConcurrent, setSavedMaxConcurrent] = useState<number>();
  const [version, setVersion] = useState("");
  const [error, setError] = useState("");
  const [showLicense, setShowLicense] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [licenseKey, setLicenseKey] = useState("");
  const [updateInfo, setUpdateInfo] = useState<UpdateResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("queue");
  const [speedSamples, setSpeedSamples] = useState<SpeedSample[]>([]);
  const jobsRef = useRef<Job[]>([]);

  const pushSpeedSample = useCallback((bps: number) => {
    setSpeedSamples((prev) => {
      const next = [...prev, { t: Date.now(), bps: Math.max(0, bps) }];
      return next.length > SPEED_HISTORY ? next.slice(next.length - SPEED_HISTORY) : next;
    });
  }, []);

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
      setSavedMaxConcurrent(set.maxConcurrent);
      if (info?.version) setVersion(info.version);
    } catch (e) {
      setError(String(e));
    }
  }, []);

  useEffect(() => {
    jobsRef.current = jobs;
  }, [jobs]);

  useEffect(() => {
    refresh();
    const off = EventsOn("download:progress", (payload: { job: Job }) => {
      const job = payload?.job ?? (payload as unknown as Job);
      if (!job?.id) return;
      setJobs((prev) => {
        const idx = prev.findIndex((j) => j.id === job.id);
        const next = idx < 0 ? [job, ...prev] : [...prev];
        if (idx >= 0) next[idx] = job;
        const totalBps = next
          .filter((j) => j.status === "running")
          .reduce((sum, j) => sum + (j.bytesPerSec || 0), 0);
        pushSpeedSample(totalBps);
        return next;
      });
    });

    const tick = window.setInterval(() => {
      const totalBps = jobsRef.current
        .filter((j) => j.status === "running")
        .reduce((sum, j) => sum + (j.bytesPerSec || 0), 0);
      pushSpeedSample(totalBps);
    }, 1000);

    return () => {
      if (typeof off === "function") off();
      window.clearInterval(tick);
    };
  }, [refresh, pushSpeedSample]);

  const sortedJobs = useMemo(() => {
    return [...jobs].sort((a, b) => {
      const at = new Date(a.createdAt as string).getTime();
      const bt = new Date(b.createdAt as string).getTime();
      return bt - at;
    });
  }, [jobs]);

  const queueJobs = useMemo(
    () => sortedJobs.filter((j) => ACTIVE_STATUSES.has(j.status)),
    [sortedJobs]
  );
  const historyJobs = useMemo(
    () => sortedJobs.filter((j) => HISTORY_STATUSES.has(j.status)),
    [sortedJobs]
  );
  const visibleJobs = tab === "queue" ? queueJobs : historyJobs;

  const tier = license?.entitlement?.tier ?? "free";
  const features = license?.entitlement?.features;
  const planLimit = features?.maxConcurrent ?? 2;
  const maxConcurrent = savedMaxConcurrent ?? planLimit;
  const activeCount = sortedJobs.filter(
    (j) => j.status === "running" || j.status === "queued"
  ).length;
  const currentBps = useMemo(
    () =>
      sortedJobs
        .filter((j) => j.status === "running")
        .reduce((sum, j) => sum + (j.bytesPerSec || 0), 0),
    [sortedJobs]
  );

  const sampleURL =
    "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4";

  async function startDownload(raw: string) {
    setError("");
    if (!raw.trim()) return;
    setBusy(true);
    try {
      await AddDownload(raw.trim());
      setUrl("");
      setTab("queue");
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

  async function onImportURLs(file: File) {
    setNotice("");
    setError("");
    if (file.size > 128 * 1024) {
      setError("Choose a UTF-8 text file up to 128 KiB.");
      return;
    }
    setBusy(true);
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      const urls = await ImportURLList(batchURLs, text);
      setBatchURLs(urls.join("\n"));
      setNotice(`${urls.length} unique URLs ready to review.`);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onBatch(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const urls = batchURLs.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      const result = await AddBatch(urls, scheduledAt ? new Date(scheduledAt).toISOString() : "");
      setBatchURLs(result.failed.join("\n"));
      if (result.failed.length) {
        setError(`${result.failed.length} downloads could not be saved. Retry the remaining URLs.`);
      } else {
        setShowBatch(false);
        setScheduledAt("");
      }
      setNotice(`Added ${result.added} downloads.`);
      setTab("queue");
      await refresh();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onConvert(id: string, format: string) {
    if (!format) return;
    setConversion(id);
    setError("");
    setNotice("");
    try {
      const path = await ConvertDownload(id, format);
      setNotice(`Converted file saved to ${path}`);
    } catch (err) {
      setError(String(err));
    } finally {
      setConversion("");
    }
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
    setError("");
    setUpdateInfo(null);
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
        subtitle={`${version ? `v${version} · ` : ""}${activeCount}/${maxConcurrent} active`}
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
            {(features?.batchDownload || features?.schedule) && (
              <button className="btn btn-ghost" type="button" aria-expanded={showBatch} onClick={() => setShowBatch(!showBatch)}>
                Batch or schedule
              </button>
            )}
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

        {showBatch && (features?.batchDownload || features?.schedule) && (
          <form className="composer batch-composer" onSubmit={onBatch}>
            <label className="composer-field">
              <span className="composer-label">Download URLs, one per line</span>
              <textarea value={batchURLs} onChange={(e) => setBatchURLs(e.target.value)} rows={4} required disabled={busy} />
            </label>
            {features?.urlListImport && (
              <label className="composer-field">
                <span className="composer-label">Import a text file</span>
                <input type="file" accept=".txt,text/plain" disabled={busy} onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void onImportURLs(file);
                }} />
              </label>
            )}
            {features?.schedule && (
              <label className="composer-field">
                <span className="composer-label">Start at local time (optional)</span>
                <input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} />
              </label>
            )}
            <button className="btn btn-primary" type="submit" disabled={busy || !batchURLs.trim()}>
              {scheduledAt ? "Schedule downloads" : "Add URLs"}
            </button>
          </form>
        )}

        {notice && <div className="banner" role="status">{notice}</div>}
        {error && <div className="banner error" role="alert">{error}</div>}
        {updateInfo && (
          <div className={`banner ${updateInfo.updateAvailable ? "warn" : ""}`}>
            <div>
              {updateInfo.updateAvailable
                ? `Update available: ${updateInfo.latestVersion}`
                : `No newer release found (installed ${updateInfo.currentVersion})`}
              {updateInfo.notes && <div>{updateInfo.notes}</div>}
            </div>
            {updateInfo.downloadUrl && (
              <button className="btn" onClick={() => BrowserOpenURL(updateInfo.downloadUrl!)}>
                Download update
              </button>
            )}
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

        <SpeedChart
          samples={speedSamples}
          currentBps={currentBps}
          activeCount={sortedJobs.filter((j) => j.status === "running").length}
        />

        <div className="library">
          <div className="list-head">
            <div className="tabs" role="tablist" aria-label="Downloads">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "queue"}
                className={`tab ${tab === "queue" ? "active" : ""}`}
                onClick={() => setTab("queue")}
              >
                Queue
                <span className="tab-count">{queueJobs.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "history"}
                className={`tab ${tab === "history" ? "active" : ""}`}
                onClick={() => setTab("history")}
              >
                History
                <span className="tab-count">{historyJobs.length}</span>
              </button>
            </div>
            <span className="list-meta">
              {tab === "queue"
                ? `${activeCount} active · cap ${maxConcurrent}`
                : `${historyJobs.length} saved`}
            </span>
          </div>

          <section className="list">
            {visibleJobs.length === 0 && tab === "queue" && (
              <div className="empty">
                <div className="empty-mark" aria-hidden />
                <p className="empty-title">
                  Paste any <span className="sticker">file</span> link
                </p>
                <p className="empty-copy">
                  Direct files use multi-chunk HTTP. Site pages (YouTube / TikTok…) use
                  yt-dlp. Completed downloads land in History.
                </p>
                <button
                  className="btn btn-primary"
                  style={{ marginTop: 16 }}
                  disabled={busy}
                  onClick={() => startDownload(sampleURL)}
                >
                  Download sample MP4
                </button>
              </div>
            )}

            {visibleJobs.length === 0 && tab === "history" && (
              <div className="empty empty-history">
                <div className="empty-mark soft" aria-hidden />
                <p className="empty-title">No history yet</p>
                <p className="empty-copy">
                  Finished, failed, and cancelled downloads show up here so you can
                  reopen folders or clear them out.
                </p>
                <button className="btn btn-ghost" type="button" onClick={() => setTab("queue")}>
                  Back to queue
                </button>
              </div>
            )}

            {visibleJobs.map((job, index) => {
              const pct = percent(job);
              const isHistory = HISTORY_STATUSES.has(job.status);
              return (
                <article
                  className={`job ${isHistory ? "job-history" : ""}`}
                  key={job.id}
                  style={{ animationDelay: `${80 + index * 35}ms` }}
                >
                  <div className="job-head">
                    <div className="job-main">
                      <div className="job-title">
                        {job.fileName || "Preparing download…"}
                      </div>
                      <div className="job-url">{job.url}</div>
                      {!isHistory && job.scheduledAt && <div className="job-when">Scheduled for {formatWhen(job.scheduledAt)}</div>}
                      {isHistory ? (
                        <div className="job-when">
                          {formatWhen(job.completedAt || job.updatedAt || job.createdAt)}
                        </div>
                      ) : null}
                    </div>
                    <div className={`status ${job.status}`}>
                      {statusLabel(job.status)}
                      {job.engine === "ytdlp" ? " · site" : ""}
                    </div>
                  </div>

                  {!isHistory || job.status === "failed" ? (
                    <div className={`progress ${job.status === "running" ? "running" : ""} ${job.status === "completed" ? "done" : ""}`}>
                      <span style={{ width: `${job.status === "completed" ? 100 : pct}%` }} />
                    </div>
                  ) : (
                    <div className="progress done">
                      <span style={{ width: "100%" }} />
                    </div>
                  )}

                  <div className="stats">
                    <div className="stat">
                      <span className="stat-label">Size</span>
                      <span className="stat-value">
                        {formatBytes(job.downloaded)}
                        {job.totalBytes > 0 ? ` / ${formatBytes(job.totalBytes)}` : ""}
                      </span>
                    </div>
                    {!isHistory ? (
                      <>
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
                      </>
                    ) : (
                      <>
                        <div className="stat">
                          <span className="stat-label">Engine</span>
                          <span className="stat-value">{job.engine === "ytdlp" ? "yt-dlp" : "HTTP"}</span>
                        </div>
                        <div className="stat">
                          <span className="stat-label">Result</span>
                          <span className="stat-value">{statusLabel(job.status)}</span>
                        </div>
                        <div className="stat">
                          <span className="stat-label">Done</span>
                          <span className="stat-value">
                            {job.status === "completed" ? "100%" : `${pct}%`}
                          </span>
                        </div>
                      </>
                    )}
                  </div>

                  {job.error && <div className="error-text">{job.error}</div>}

                  <div className="job-actions">
                    {job.status === "completed" && features?.convert && (
                      <select
                        className="btn btn-sm"
                        aria-label={`Convert ${job.fileName || "download"}`}
                        value=""
                        disabled={Boolean(conversion)}
                        onChange={(e) => void onConvert(job.id, e.target.value)}
                      >
                        <option value="">{conversion === job.id ? "Converting…" : "Convert to…"}</option>
                        <option value="mp4">MP4</option>
                        <option value="mkv">MKV</option>
                        <option value="mp3">MP3</option>
                      </select>
                    )}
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
                      {isHistory ? "Clear" : "Remove"}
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
              Max concurrent (plan limit {planLimit})
              <input
                type="number"
                min={1}
                max={planLimit}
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
            {features?.speedLimit && (
              <label>
                Per-download speed limit (KiB/s, 0 for unlimited)
                <input type="number" min={0} max={1048576} step={1} value={settings.speedLimitKiB}
                  onChange={(e) => setSettings(app.Settings.createFrom({ ...settings, speedLimitKiB: Number(e.target.value) }))} />
              </label>
            )}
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
