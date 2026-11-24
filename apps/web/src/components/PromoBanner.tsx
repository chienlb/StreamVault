"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import styles from "./PromoBanner.module.css";

const STORAGE_KEY = "sv-promo-banner-dismissed";
const VOUCHER = "SV-TRIAL-DEV-0001";

export function PromoBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(STORAGE_KEY) === "1") return;
    } catch {
      // ignore
    }
    setVisible(true);
  }, []);

  function dismiss() {
    setVisible(false);
    try {
      sessionStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // ignore
    }
  }

  if (!visible) return null;

  return (
    <div className={styles.banner} role="region" aria-label="Promotion">
      <div className={styles.shine} aria-hidden />
      <div className={`container ${styles.inner}`}>
        <span className={styles.pillTag}>
          <span className={styles.dot} aria-hidden />
          Soft launch
        </span>
        <p className={styles.copy}>
          Try Pro free for 7 days — code{" "}
          <span className={styles.code}>{VOUCHER}</span>
        </p>
        <Link className={styles.cta} href="/unlock-pro?plan=trial">
          Start free trial
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
            <path
              d="M3 7h8M7.5 3.5 11 7l-3.5 3.5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </Link>
        <button
          type="button"
          className={styles.close}
          aria-label="Dismiss banner"
          onClick={dismiss}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
            <path
              d="M3 3l8 8M11 3L3 11"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
    </div>
  );
}
