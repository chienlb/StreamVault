"use client";

import { motion, useReducedMotion } from "framer-motion";
import styles from "./Hero.module.css";

export function Hero() {
  const reduce = useReducedMotion();

  return (
    <section className={styles.hero}>
      <div className="container-narrow">
        <motion.div
          className={styles.stack}
          initial={reduce ? false : "hidden"}
          animate="show"
          variants={{
            hidden: {},
            show: { transition: { staggerChildren: 0.1 } },
          }}
        >
          <motion.span
            className="eyebrow"
            variants={{
              hidden: { opacity: 0, y: 16 },
              show: { opacity: 1, y: 0 },
            }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          >
            Desktop downloads, motion-first polish
          </motion.span>

          <motion.h1
            className={`display ${styles.title}`}
            variants={{
              hidden: { opacity: 0, y: 28 },
              show: { opacity: 1, y: 0 },
            }}
            transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
          >
            Download without the{" "}
            <span className="sticker">drama</span>
          </motion.h1>

          <motion.p
            className={`lead ${styles.lead}`}
            variants={{
              hidden: { opacity: 0, y: 18 },
              show: { opacity: 1, y: 0 },
            }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          >
            StreamVault is a desktop downloader for any file — video, zip, pdf,
            iso, and more. Multi-chunk HTTP, pause/resume, and batch power —
            without proxying a single byte through your server.
          </motion.p>

          <motion.div
            className={styles.cta}
            variants={{
              hidden: { opacity: 0, y: 16 },
              show: { opacity: 1, y: 0 },
            }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
          >
            <a className="pill pill-lavender" href="#pricing">
              Try StreamVault free
            </a>
            <a className="pill pill-ghost" href="#showcase">
              See the vibe
            </a>
          </motion.div>
        </motion.div>
      </div>

      <motion.div
        className={styles.orbit}
        aria-hidden
        initial={reduce ? false : { opacity: 0, scale: 0.92 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.35, duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className={`${styles.blob} ${styles.blobA}`} />
        <div className={`${styles.blob} ${styles.blobB}`} />
        <div className={`${styles.blob} ${styles.blobC}`} />
      </motion.div>
    </section>
  );
}
