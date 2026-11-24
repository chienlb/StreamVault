import { useMemo } from "react";
import styles from "./SpeedChart.module.css";

export type SpeedSample = {
  t: number;
  bps: number;
};

type Props = {
  samples: SpeedSample[];
  currentBps: number;
  activeCount: number;
};

function formatSpeed(n: number): string {
  if (!n || n < 0) return "0 B/s";
  const units = ["B/s", "KB/s", "MB/s", "GB/s"];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function SpeedChart({ samples, currentBps, activeCount }: Props) {
  const { path, area, peak, avg } = useMemo(() => {
    const w = 320;
    const h = 72;
    const padX = 2;
    const padY = 6;
    const values = samples.map((s) => Math.max(0, s.bps));
    const peakVal = Math.max(...values, currentBps, 1);
    const avgVal =
      values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : 0;

    if (values.length < 2) {
      return {
        path: "",
        area: "",
        peak: peakVal,
        avg: avgVal,
      };
    }

    const points = values.map((v, i) => {
      const x = padX + (i / (values.length - 1)) * (w - padX * 2);
      const y = h - padY - (v / peakVal) * (h - padY * 2);
      return [x, y] as const;
    });

    const line = points
      .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`)
      .join(" ");
    const areaPath = `${line} L${points[points.length - 1][0].toFixed(1)} ${(h - padY).toFixed(1)} L${points[0][0].toFixed(1)} ${(h - padY).toFixed(1)} Z`;

    return { path: line, area: areaPath, peak: peakVal, avg: avgVal };
  }, [samples, currentBps]);

  return (
    <section className={styles.wrap} aria-label="Download speed chart">
      <div className={styles.head}>
        <div>
          <div className={styles.label}>Live throughput</div>
          <div className={styles.speed}>{formatSpeed(currentBps)}</div>
        </div>
        <div className={styles.meta}>
          <span>
            Peak <strong>{formatSpeed(peak)}</strong>
          </span>
          <span>
            Avg <strong>{formatSpeed(avg)}</strong>
          </span>
          <span>
            Active <strong>{activeCount}</strong>
          </span>
        </div>
      </div>

      <div className={styles.chart}>
        <svg viewBox="0 0 320 72" preserveAspectRatio="none" className={styles.svg}>
          <defs>
            <linearGradient id="speedFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#7a40ed" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#7de2ff" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id="speedStroke" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#7a40ed" />
              <stop offset="55%" stopColor="#b593ff" />
              <stop offset="100%" stopColor="#7de2ff" />
            </linearGradient>
          </defs>
          <line x1="0" y1="24" x2="320" y2="24" className={styles.grid} />
          <line x1="0" y1="48" x2="320" y2="48" className={styles.grid} />
          {area ? <path d={area} fill="url(#speedFill)" /> : null}
          {path ? (
            <path d={path} fill="none" stroke="url(#speedStroke)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          ) : (
            <text x="160" y="40" textAnchor="middle" className={styles.empty}>
              Waiting for transfer…
            </text>
          )}
        </svg>
      </div>
    </section>
  );
}
