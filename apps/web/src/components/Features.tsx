"use client";

import { Reveal } from "./Reveal";
import styles from "./Features.module.css";

const features = [
  {
    title: "Multi-chunk HTTP",
    copy: "Up to 16 parallel Range connections for any file — video, zip, pdf, iso.",
  },
  {
    title: "HTTP Range resume",
    copy: "Pick up where you left off. Flaky Wi‑Fi meets stubborn downloads.",
  },
  {
    title: "Site + direct files",
    copy: "yt-dlp for video pages. Raw multi-chunk HTTP for any direct CDN file.",
  },
  {
    title: "No file proxy",
    copy: "Files download straight to your PC. We never relay the bytes.",
  },
  {
    title: "Freemium gates",
    copy: "Free stays useful. Pro unlocks concurrency, batch, and convert.",
  },
  {
    title: "Windows-first",
    copy: "Wails + React craft with a path to macOS when you’re ready.",
  },
];

export function Features() {
  return (
    <section id="product" className="section">
      <div className="container">
        <Reveal>
          <div className="section-head">
            <span className="eyebrow">Details worth obsessing over</span>
            <h2 className="display">
              Built for people who{" "}
              <span className="sticker sticker-lilac">download</span>
            </h2>
          </div>
        </Reveal>

        <div className={styles.grid}>
          {features.map((f, i) => (
            <Reveal key={f.title} delay={i * 0.05}>
              <article className={styles.item}>
                <div className={styles.index}>{String(i + 1).padStart(2, "0")}</div>
                <h3>{f.title}</h3>
                <p>{f.copy}</p>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
