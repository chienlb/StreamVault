import { useCallback, useEffect, useState } from "react";
import {
  Quit,
  WindowIsMaximised,
  WindowMinimise,
  WindowToggleMaximise,
} from "../wailsjs/runtime/runtime";
import logoUrl from "./assets/logo.png";

type Props = {
  subtitle: string;
  tier: string;
  busy?: boolean;
  onFolder: () => void;
  onUpdates: () => void;
  onSettings: () => void;
  onLicense: () => void;
};

export function TitleBar({
  subtitle,
  tier,
  busy,
  onFolder,
  onUpdates,
  onSettings,
  onLicense,
}: Props) {
  const [maximised, setMaximised] = useState(false);

  const refreshMax = useCallback(async () => {
    try {
      setMaximised(await WindowIsMaximised());
    } catch {
      // browser preview / unbound runtime
    }
  }, []);

  useEffect(() => {
    refreshMax();
    const onResize = () => refreshMax();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [refreshMax]);

  function toggleMax() {
    WindowToggleMaximise();
    setTimeout(refreshMax, 80);
  }

  return (
    <header className="chrome">
      <div className="chrome-drag" onDoubleClick={toggleMax}>
        <div className="chrome-brand">
          <img
            className="chrome-mark"
            src={logoUrl}
            width={34}
            height={34}
            alt=""
            aria-hidden
          />
          <div className="chrome-titles">
            <div className="chrome-name">
              Stream<span>Vault</span>
            </div>
            <div className="chrome-sub">{subtitle}</div>
          </div>
        </div>

        <div className="chrome-actions no-drag">
          <span className={`tier-tag ${tier}`}>{tier}</span>
          <button className="btn btn-ghost btn-sm" type="button" onClick={onFolder}>
            Folder
          </button>
          <button
            className="btn btn-ghost btn-sm"
            type="button"
            onClick={onUpdates}
            disabled={busy}
          >
            Updates
          </button>
          <button className="btn btn-sm" type="button" onClick={onSettings}>
            Settings
          </button>
          <button className="btn btn-primary btn-sm" type="button" onClick={onLicense}>
            License
          </button>
        </div>
      </div>

      <div className="window-controls no-drag">
        <button
          type="button"
          className="win-btn"
          aria-label="Minimize"
          onClick={() => WindowMinimise()}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
            <path d="M2 6h8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </button>
        <button
          type="button"
          className="win-btn"
          aria-label={maximised ? "Restore" : "Maximize"}
          onClick={toggleMax}
        >
          {maximised ? (
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
              <rect x="3.2" y="4" width="5.5" height="5.5" rx="1" fill="none" stroke="currentColor" strokeWidth="1.25" />
              <path d="M4.4 4V3.2A1 1 0 0 1 5.4 2.2h4.4A1 1 0 0 1 10.8 3.2v4.4a1 1 0 0 1-1 1H9.2" fill="none" stroke="currentColor" strokeWidth="1.25" />
            </svg>
          ) : (
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
              <rect
                x="2.5"
                y="2.5"
                width="7"
                height="7"
                rx="1.2"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.25"
              />
            </svg>
          )}
        </button>
        <button
          type="button"
          className="win-btn win-close"
          aria-label="Close"
          onClick={() => Quit()}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
            <path
              d="M3 3l6 6M9 3L3 9"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
    </header>
  );
}
