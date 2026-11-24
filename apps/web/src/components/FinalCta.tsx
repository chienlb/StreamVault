"use client";

import { motion } from "framer-motion";
import { Reveal } from "./Reveal";
import styles from "./FinalCta.module.css";

export function FinalCta() {
  return (
    <section id="cta" className={`section ${styles.section}`}>
      <div className="container">
        <Reveal>
          <motion.div
            className={styles.panel}
            whileHover={{ scale: 1.01 }}
            transition={{ type: "spring", stiffness: 260, damping: 22 }}
          >
            <span className="eyebrow" style={{ background: "rgba(255,255,255,0.55)" }}>
              Ready when you are
            </span>
            <h2 className="display">
              Try StreamVault{" "}
              <span className="sticker sticker-cyan">today</span>
            </h2>
            <p className="lead">
              Free forever for everyday files. Upgrade when batch queues and convert
              become the whole point.
            </p>
            <div className={styles.actions}>
              <a className="pill pill-ink" href="#pricing">
                Get the free plan
              </a>
              <a className="pill pill-lavender" href="#pricing">
                Unlock Pro
              </a>
            </div>
          </motion.div>
        </Reveal>
      </div>
    </section>
  );
}
