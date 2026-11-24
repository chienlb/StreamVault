import type { Metadata } from "next";
import Link from "next/link";
import { AuthPerks } from "@/components/AuthPerks";
import { BrandLogo } from "@/components/BrandLogo";
import { HashLink } from "@/components/HashLink";
import { LoginForm } from "@/components/LoginForm";
import styles from "./login.module.css";

export const metadata: Metadata = {
  title: "Log in — StreamVault",
  description: "Sign in to your StreamVault account.",
};

export default function LoginPage() {
  return (
    <main className={styles.page}>
      <div className={styles.glow} aria-hidden />
      <div className={styles.glowB} aria-hidden />

      <header className={styles.top}>
        <Link href="/" className={styles.logo} aria-label="StreamVault home">
          <BrandLogo />
        </Link>
        <div className={styles.topActions}>
          <Link className="pill pill-ghost" href="/register">
            Sign up
          </Link>
          <HashLink className="pill pill-ink" hash="download">
            Get app
          </HashLink>
        </div>
      </header>

      <section className={styles.panel}>
        <div className={styles.copy}>
          <p className="eyebrow">Welcome back</p>
          <h1 className={`display ${styles.title}`}>
            Log in to <span className="sticker sticker-lilac">StreamVault</span>
          </h1>
          <p className={`lead ${styles.lead}`}>
            Manage licenses, devices, and download preferences from one place.
          </p>
          <div className={styles.chips}>
            <span className={styles.chip}>Any file type</span>
            <span className={styles.chip}>Resume downloads</span>
            <span className={styles.chip}>Pro unlocks</span>
          </div>
          <AuthPerks />
        </div>

        <div className={styles.formShell}>
          <div className={styles.formHead}>
            <h2>Log in</h2>
            <p>Use the email you registered with.</p>
          </div>
          <LoginForm />
        </div>
      </section>
    </main>
  );
}
