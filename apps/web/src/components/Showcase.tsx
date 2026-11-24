"use client";

import { motion } from "framer-motion";
import { Reveal } from "./Reveal";
import styles from "./Showcase.module.css";

const cards = [
  {
    title: "Queue that breathes",
    copy: "Live speed, ETA, and progress for every file — with pause/resume that sticks.",
    tone: "lilac",
    tag: "Core",
    visual: "progress",
  },
  {
    title: "Batch like a pro",
    copy: "Drop a list of direct file URLs and let StreamVault fan out the work.",
    tone: "yellow",
    tag: "Pro",
    visual: "batch",
  },
  {
    title: "License without friction",
    copy: "Activate, validate, deactivate — one device, clear entitlements.",
    tone: "cyan",
    tag: "SaaS",
    visual: "license",
  },
  {
    title: "Any file, local",
    copy: "Video, zip, pdf, iso — straight to your machine, no proxy.",
    tone: "coral",
    tag: "Architecture",
    visual: "local",
  },
];

export function Showcase() {
  return (
    <section id="showcase" className={`section ${styles.section}`}>
      <div className="container">
        <Reveal>
          <div className="section-head">
            <span className="eyebrow">Creative range</span>
            <h2 className="display">
              Colorful cards. Quiet{" "}
              <span className="sticker sticker-cyan">confidence</span>
            </h2>
            <p className="lead" style={{ maxWidth: "34rem" }}>
              A minimal editorial canvas with playful product moments — zoomed-in
              on the bits that matter.
            </p>
          </div>
        </Reveal>

        <div className={styles.grid}>
          {cards.map((card, i) => (
            <Reveal key={card.title} delay={i * 0.06}>
              <motion.article
                className={`${styles.card} ${styles[card.tone]}`}
                whileHover={{ y: -6, rotate: i % 2 === 0 ? -0.6 : 0.6 }}
                transition={{ type: "spring", stiffness: 320, damping: 22 }}
              >
                <div className={styles.cardTop}>
                  <span className={styles.tag}>{card.tag}</span>
                </div>
                <div className={`${styles.visual} ${styles[card.visual]}`} aria-hidden>
                  {card.visual === "progress" && (
                    <>
                      <div className={styles.bar} />
                      <div className={styles.barShort} />
                      <div className={styles.dotRow}>
                        <span />
                        <span />
                        <span />
                      </div>
                    </>
                  )}
                  {card.visual === "batch" && (
                    <div className={styles.stackBlocks}>
                      <span />
                      <span />
                      <span />
                    </div>
                  )}
                  {card.visual === "license" && (
                    <div className={styles.keyShape}>
                      <span className={styles.keyHole} />
                    </div>
                  )}
                  {card.visual === "local" && (
                    <div className={styles.folder}>
                      <span />
                    </div>
                  )}
                </div>
                <div className={styles.cardBody}>
                  <h3>{card.title}</h3>
                  <p>{card.copy}</p>
                </div>
              </motion.article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
