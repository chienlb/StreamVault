"use client";

import { FormEvent, useState } from "react";
import { motion } from "framer-motion";
import styles from "./LoginForm.module.css";

export function RegisterForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setOk("");
    if (!name.trim() || !email.trim() || !password) {
      setError("Fill in name, email, and password.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    if (!agree) {
      setError("Accept the terms to continue.");
      return;
    }
    setBusy(true);
    try {
      // UI-only for now — wire to auth API later
      await new Promise((r) => setTimeout(r, 800));
      setOk("Account created (demo). You can log in next.");
    } catch {
      setError("Could not create account. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <motion.form
      className={styles.form}
      onSubmit={onSubmit}
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1], delay: 0.08 }}
      noValidate
    >
      <div className={styles.field}>
        <label htmlFor="name">Name</label>
        <input
          id="name"
          name="name"
          type="text"
          autoComplete="name"
          placeholder="Your name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={busy}
        />
      </div>

      <div className={styles.field}>
        <label htmlFor="email">Email</label>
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

      <div className={styles.field}>
        <label htmlFor="password">Password</label>
        <div className={styles.passwordWrap}>
          <input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="At least 8 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={busy}
          />
          <button
            type="button"
            className={styles.reveal}
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Hide password" : "Show password"}
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
      </div>

      <div className={styles.field}>
        <label htmlFor="confirm">Confirm password</label>
        <input
          id="confirm"
          name="confirm"
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          placeholder="Repeat password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          disabled={busy}
        />
      </div>

      <label className={styles.remember}>
        <input
          type="checkbox"
          checked={agree}
          onChange={(e) => setAgree(e.target.checked)}
          disabled={busy}
        />
        <span>
          I agree to the <a href="/#product">terms</a>
        </span>
      </label>

      {error ? <p className={styles.error}>{error}</p> : null}
      {ok ? (
        <p className={styles.ok}>
          {ok}{" "}
          <a href="/login" style={{ fontWeight: 700 }}>
            Log in
          </a>
        </p>
      ) : null}

      <button className={`pill pill-ink ${styles.submit}`} type="submit" disabled={busy}>
        {busy ? "Creating…" : "Create account"}
      </button>

      <p className={styles.footerNote}>
        Already have an account? <a href="/login">Log in</a>
      </p>
    </motion.form>
  );
}
