"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { accountRequest } from "@/lib/account";
import styles from "./LoginForm.module.css";

export function PasswordRecovery() {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const fragment = window.location.hash.slice(1);
    if (fragment) {
      const value = new URLSearchParams(fragment).get("token");
      window.history.replaceState(null, "", window.location.pathname);
      if (value && /^[A-Za-z0-9_-]{43}$/.test(value)) setToken(value);
      else setError("This reset link is invalid. Request a new one.");
    }
    setReady(true);
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (token && password !== confirmation) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      if (token) {
        await accountRequest("/reset-password", "POST", {token, password});
        setPassword("");
        setConfirmation("");
      } else {
        await accountRequest("/forgot-password", "POST", {email: email.trim()});
      }
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.form}>
      <h1>{token ? "Choose a new password" : "Reset your password"}</h1>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {done ? (
        <p role="status">{token
          ? "Your password was changed. Log in with your new password."
          : "If an account matches that address, check your email for a reset link."}</p>
      ) : ready && (
        <form className={styles.form} onSubmit={submit}>
          {token ? (
            <>
              <label className={styles.field}>New password
                <input type="password" autoComplete="new-password" required minLength={8} maxLength={128}
                  value={password} onChange={(event) => setPassword(event.target.value)} />
              </label>
              <label className={styles.field}>Confirm password
                <input type="password" autoComplete="new-password" required minLength={8} maxLength={128}
                  value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
              </label>
            </>
          ) : (
            <label className={styles.field}>Email
              <input type="email" autoComplete="email" required maxLength={254}
                value={email} onChange={(event) => setEmail(event.target.value)} />
            </label>
          )}
          <button className="pill pill-ink" disabled={busy}>{token ? "Change password" : "Email reset link"}</button>
        </form>
      )}
      {token && !done && <Link href="/reset-password" onClick={() => { setToken(""); setError(""); }}>Request a new link</Link>}
      <Link href="/login">Back to login</Link>
    </section>
  );
}
