"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { AccountError, accountRequest } from "@/lib/account";
import styles from "./LoginForm.module.css";

type Device = {id: string; deviceName: string | null; lastValidatedAt: string};
type License = {
  id: string; key: string; tier: string; active: boolean;
  expiresAt: string | null; devices: Device[];
};
type Account = {name: string; email: string; trialUsed: boolean; licenses: License[]};

export function AccountPanel() {
  const [account, setAccount] = useState<Account>();
  const [signedOut, setSignedOut] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");

  const refresh = useCallback(async () => {
    try {
      const profile = await accountRequest<Account>();
      setAccount(profile);
      setName(profile.name);
      setSignedOut(false);
    } catch (err) {
      if (err instanceof AccountError && err.status === 401) {
        setAccount(undefined);
        setSignedOut(true);
        return;
      }
      throw err;
    }
  }, []);

  useEffect(() => {
    const checkout = new URLSearchParams(window.location.search).get("checkout");
    if (checkout === "success") setMessage("Licenses appear here after payment is confirmed. Refresh to check for your new key.");
    if (checkout === "cancelled") setMessage("Checkout was cancelled.");
    void refresh().catch((err: Error) => setError(err.message));
  }, [refresh]);

  async function action(run: () => Promise<unknown>, feedback = "") {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await run();
      await refresh();
      setMessage(feedback);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  function checkout(plan: "pro" | "lifetime") {
    void action(async () => {
      const {url} = await accountRequest<{url: string}>("/checkout", "POST", {plan});
      window.location.assign(url);
    });
  }

  return (
    <div className={styles.form}>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {signedOut && (
        <p><Link href="/login">Log in</Link> or <Link href="/register">create an account</Link> to manage licenses and buy a plan.</p>
      )}
      {!account && !signedOut && !error && <p>Loading account…</p>}
      {account && (
        <>
          <p>Signed in as {account.email}</p>
          <button className="pill pill-ghost" disabled={busy} onClick={() => action(() => accountRequest("/logout", "POST"))}>Log out</button>
          <form className={styles.form} onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void action(() => accountRequest("/profile", "PATCH", {name}), "Profile saved.");
          }}>
            <label className={styles.field}>Name
              <input value={name} required maxLength={100} onChange={(e) => setName(e.target.value)} />
            </label>
            <button className="pill pill-ink" disabled={busy}>Save profile</button>
          </form>
          <form className={styles.form} onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void action(async () => {
              await accountRequest("/password", "POST", {current, password});
              setCurrent("");
              setPassword("");
            }, "Password changed. Log in again.");
          }}>
            <label className={styles.field}>Current password
              <input type="password" autoComplete="current-password" value={current} required onChange={(e) => setCurrent(e.target.value)} />
            </label>
            <label className={styles.field}>New password
              <input type="password" autoComplete="new-password" value={password} required minLength={8} maxLength={128} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <button className="pill pill-ink" disabled={busy}>Change password</button>
          </form>
          <section className={styles.form}>
            <h2>Plans</h2>
            <button className="pill pill-ink" disabled={busy} onClick={() => checkout("pro")}>Buy one year of Pro</button>
            <button className="pill pill-ink" disabled={busy} onClick={() => checkout("lifetime")}>Buy Lifetime</button>
            {!account.trialUsed && <button className="pill pill-ghost" disabled={busy} onClick={() => action(() => accountRequest("/trial", "POST"), "Trial started.")}>Start a 7-day trial</button>}
          </section>
          <section className={styles.form}>
            <h2>Licenses and devices</h2>
            {account.licenses.length ? <p>Paste an active key into License in the desktop app.</p> : <p>Your purchased and trial licenses appear here.</p>}
            {account.licenses.map((license) => (
              <div key={license.id} className={styles.form}>
                <p><strong>{license.tier.toUpperCase()}</strong> · {license.active && (!license.expiresAt || Date.parse(license.expiresAt) > Date.now()) ? "Active" : "Inactive"}</p>
                <label className={styles.field}>License key <input readOnly value={license.key} onFocus={(event) => event.target.select()} /></label>
                {license.expiresAt && <p>Expires {new Date(license.expiresAt).toLocaleDateString()}</p>}
                {license.devices.map((device) => (
                  <div key={device.id}>
                    <span>{device.deviceName || "Desktop device"} · Last seen {new Date(device.lastValidatedAt).toLocaleDateString()}</span>{" "}
                    <button className="pill pill-ghost" disabled={busy} onClick={() => action(() =>
                      accountRequest("/licenses/" + license.id + "/devices/" + device.id, "DELETE"), "Device removed."
                    )}>Remove device</button>
                  </div>
                ))}
              </div>
            ))}
            <button className="pill pill-ghost" disabled={busy} onClick={() => { void refresh().catch((err: Error) => setError(err.message)); }}>Refresh licenses</button>
          </section>
        </>
      )}
    </div>
  );
}
