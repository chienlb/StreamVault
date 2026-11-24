"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { HashLink } from "./HashLink";
import styles from "./LoginForm.module.css";

const API =
  process.env.NEXT_PUBLIC_LICENSE_API_URL?.replace(/\/$/, "") ||
  "http://localhost:3100";

const TRIAL_KEY = "SV-TRIAL-DEV-0001";

function deviceId() {
  if (typeof window === "undefined") return "web-pending";
  const key = "sv_web_device_id";
  let id = localStorage.getItem(key);
  if (!id) {
    id = `web-${crypto.randomUUID()}`;
    localStorage.setItem(key, id);
  }
  return id;
}

export function UnlockProForm() {
  const search = useSearchParams();
  const [licenseKey, setLicenseKey] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [tier, setTier] = useState("");
  const id = useMemo(() => (typeof window !== "undefined" ? deviceId() : ""), []);

  useEffect(() => {
    if (search.get("plan") === "trial" && !licenseKey) {
      setLicenseKey(TRIAL_KEY);
    }
  }, [search, licenseKey]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setOk("");
    setTier("");
    const key = licenseKey.trim().toUpperCase();
    if (!key) {
      setError("Enter your license key.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API}/licenses/activate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          licenseKey: key,
          deviceId: id || deviceId(),
          deviceName: email.trim() || "StreamVault Web",
          appVersion: "web-0.1.0",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || data.error || `HTTP ${res.status}`);
      }
      const plan = data.entitlement?.tier || data.tier || "pro";
      setTier(String(plan));
      setOk(
        `Unlocked ${String(plan).toUpperCase()}. Open the desktop app and paste the same key to activate on your PC.`
      );
      try {
        localStorage.setItem("sv_license_key", key);
        if (data.token) localStorage.setItem("sv_license_token", data.token);
      } catch {
        /* ignore */
      }
    } catch (err) {
      const msg = String(err instanceof Error ? err.message : err);
      if (/Failed to fetch|NetworkError|fetch/i.test(msg)) {
        setError(
          "Cannot reach License API. Start it with MEMORY_MODE=true (npm run license-api:dev), then retry."
        );
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <motion.form
      className={styles.form}
      onSubmit={onSubmit}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1], delay: 0.06 }}
      noValidate
    >
      <div className={styles.field}>
        <label htmlFor="licenseKey">License key</label>
        <input
          id="licenseKey"
          name="licenseKey"
          type="text"
          autoComplete="off"
          spellCheck={false}
          placeholder="SV-PRO-DEV-0001"
          value={licenseKey}
          onChange={(e) => setLicenseKey(e.target.value)}
          disabled={busy}
        />
      </div>

      <div className={styles.field}>
        <label htmlFor="email">Email (optional)</label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@studio.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={busy}
        />
      </div>

      {error ? <p className={styles.error}>{error}</p> : null}
      {ok ? (
        <p className={styles.ok}>
          {ok}
          {tier ? (
            <>
              {" "}
              <HashLink hash="download">Download app</HashLink>
            </>
          ) : null}
        </p>
      ) : null}

      <button className={`pill pill-lavender ${styles.submit}`} type="submit" disabled={busy}>
        {busy ? "Unlocking…" : "Unlock Pro"}
      </button>

      <p className={styles.footerNote}>
        Need a key? <HashLink hash="pricing">See plans</HashLink>
        {" · "}
        Trial: <code>SV-TRIAL-DEV-0001</code>
        {" · "}
        Pro: <code>SV-PRO-DEV-0001</code>
      </p>
    </motion.form>
  );
}
