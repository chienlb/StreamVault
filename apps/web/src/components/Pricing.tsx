"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { HashLink } from "./HashLink";
import { Reveal } from "./Reveal";
import styles from "./Pricing.module.css";

const plans = [
  {
    name: "Free",
    price: "0đ",
    period: "forever",
    blurb: "Any file type. Two concurrent downloads. Progress you can trust.",
    cta: "Start free",
    featured: false,
    href: "download" as const,
    perks: [
      "Any file (video, zip, pdf, iso…)",
      "Multi-chunk HTTP",
      "Pause / resume",
      "History + speed/ETA",
      "2 concurrent",
    ],
  },
  {
    name: "Pro",
    price: "199K",
    period: "1 year / device",
    blurb: "Batch any file list, convert media, and schedule without babysitting.",
    cta: "Go Pro",
    trialCta: "Start 7-day trial",
    featured: true,
    href: "unlock" as const,
    perks: [
      "Everything in Free",
      "Batch + URL lists",
      "Higher concurrency",
      "Convert MP4 / MKV / MP3",
      "Schedule + speed limits",
      "7-day full trial available",
    ],
  },
  {
    name: "Lifetime",
    price: "499K",
    period: "one-time",
    blurb: "Pay once. Keep Pro power. Major updates for a defined window.",
    cta: "Buy lifetime",
    featured: false,
    href: "unlock" as const,
    perks: [
      "All Pro features",
      "1 device license",
      "Priority activation",
      "Update window included",
    ],
  },
];

export function Pricing() {
  return (
    <section id="pricing" className={`section ${styles.section}`}>
      <div className="container">
        <Reveal>
          <div className="section-head">
            <span className="eyebrow">Pricing</span>
            <h2 className="display">
              Soft launch numbers.{" "}
              <span className="sticker">Serious</span> craft.
            </h2>
            <p className="lead" style={{ maxWidth: "34rem" }}>
              Free forever, try Pro for 7 days, then Freemium + Lifetime. License
              keys activate against our Nest API in one click.
            </p>
          </div>
        </Reveal>

        <div className={styles.grid}>
          {plans.map((plan, i) => (
            <Reveal key={plan.name} delay={i * 0.08}>
              <motion.article
                className={`${styles.card} ${plan.featured ? styles.featured : ""}`}
                whileHover={{ y: -8 }}
                transition={{ type: "spring", stiffness: 300, damping: 24 }}
              >
                {plan.featured ? <span className={styles.badge}>Most loved</span> : null}
                <h3>{plan.name}</h3>
                <div className={styles.price}>
                  <strong>{plan.price}</strong>
                  <span>{plan.period}</span>
                </div>
                <p className={styles.blurb}>{plan.blurb}</p>
                <ul>
                  {plan.perks.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
                <div className={styles.ctaStack}>
                  {plan.href === "download" ? (
                    <HashLink className="pill pill-ink" hash="download">
                      {plan.cta}
                    </HashLink>
                  ) : (
                    <Link
                      className={`pill ${plan.featured ? "pill-lavender" : "pill-ink"}`}
                      href="/unlock-pro"
                    >
                      {plan.cta}
                    </Link>
                  )}
                  {"trialCta" in plan && plan.trialCta ? (
                    <Link className={`pill pill-ghost ${styles.trialBtn}`} href="/unlock-pro?plan=trial">
                      {plan.trialCta}
                    </Link>
                  ) : null}
                </div>
              </motion.article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
