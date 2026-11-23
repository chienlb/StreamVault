"use client";

import { Reveal } from "./Reveal";
import styles from "./Features.module.css";

const features = [
  {
    title: "HTTP Range resume",
    copy: "Pick up where you left off. Flaky Wi‑Fi meets stubborn downloads.",
  },
  {
    title: "Freemium gates",
    copy: "Free stays useful. Pro unlocks concurrency, batch, and convert.",
  },
  {
    title: "Local history",
    copy: "SQLite remembers jobs, settings, and your license cache.",
  },
  {
    title: "No video proxy",
    copy: "Customers pull files directly. You sell software — not bandwidth.",
  },
  {
    title: "Update checks",
    copy: "Manifest-aware releases keep the desktop app quietly current.",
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
              Built for creators who{" "}
              <span className="sticker sticker-lilac">ship</span>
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
