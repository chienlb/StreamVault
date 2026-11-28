"use client";

import { motion } from "framer-motion";
import { HashLink } from "./HashLink";
import { Reveal } from "./Reveal";
import styles from "./Download.module.css";

const extSteps = [
  <>Keep StreamVault desktop running (bridge on <code>127.0.0.1:17832</code>).</>,
  <>
    Open <code>chrome://extensions</code> or <code>edge://extensions</code>.
  </>,
  <>Enable Developer mode → Load unpacked → select <code>apps/extension</code>.</>,
  <>Open a page with files/media → popup → Send to StreamVault.</>,
];

export function Download() {
  return (
    <section id="download" className={`section ${styles.section}`}>
      <div className="container">
        <Reveal>
          <div className="section-head">
            <span className="eyebrow">Get StreamVault</span>
            <h2 className="display">
              App +{" "}
              <span className="sticker sticker-cyan">extension</span>
            </h2>
            <p className="lead" style={{ maxWidth: "34rem" }}>
              Install the Windows desktop app, then load the capture extension to
              send links from Chrome or Edge.
            </p>
          </div>
        </Reveal>

        <div className={styles.grid}>
          <Reveal>
            <motion.article
              className={`${styles.card} ${styles.cardDesktop}`}
              whileHover={{ y: -6 }}
              transition={{ type: "spring", stiffness: 320, damping: 22 }}
            >
              <span className={styles.tag}>Desktop</span>
              <h3>Windows app</h3>
              <p>
                Multi-chunk HTTP for any file, yt-dlp for site pages, pause/resume,
                and the local bridge for the extension.
              </p>
              <div className={styles.actions}>
                <a className="pill pill-lavender" href={process.env.NEXT_PUBLIC_WINDOWS_DOWNLOAD_URL || "https://github.com/chienlb/StreamVault/releases/latest"}>
                  Download for Windows
                </a>
                <HashLink className="pill pill-ghost" hash="pricing">
                  See plans
                </HashLink>
              </div>
              <p className={styles.meta}>Windows 10+ · x64 · WebView2</p>
            </motion.article>
          </Reveal>

          <Reveal delay={0.06}>
            <motion.article
              className={`${styles.card} ${styles.cardExt}`}
              whileHover={{ y: -6 }}
              transition={{ type: "spring", stiffness: 320, damping: 22 }}
            >
              <span className={styles.tag}>Chrome / Edge</span>
              <h3>Capture extension</h3>
              <p>Load unpacked from the repo while we ship a store listing.</p>
              <ol className={styles.steps}>
                {extSteps.map((step, i) => (
                  <li key={i}>
                    <span className={styles.num}>{i + 1}</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
              <div className={styles.actions}>
                <a
                  className="pill pill-ink"
                  href="https://github.com/chienlb/StreamVault/tree/main/apps/extension"
                  target="_blank"
                  rel="noreferrer"
                >
                  Open extension on GitHub
                </a>
              </div>
              <p className={styles.meta}>MV3 · Active tab only · Needs desktop bridge</p>
            </motion.article>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
