import type { Metadata } from "next";
import Link from "next/link";
import { AuthPerks } from "@/components/AuthPerks";
import { BrandLogo } from "@/components/BrandLogo";
import { HashLink } from "@/components/HashLink";
import { RegisterForm } from "@/components/RegisterForm";
import styles from "../login/login.module.css";

export const metadata: Metadata = {
  title: "Sign up — StreamVault",
  description: "Create a StreamVault account to manage licenses and devices.",
};

export default function RegisterPage() {
  return (
    <main className={styles.page}>
      <div className={styles.glow} aria-hidden />
      <div className={styles.glowB} aria-hidden />

      <header className={styles.top}>
        <Link href="/" className={styles.logo} aria-label="StreamVault home">
          <BrandLogo />
        </Link>
        <div className={styles.topActions}>
          <Link className="pill pill-ghost" href="/login">
            Log in
          </Link>
          <HashLink className="pill pill-ink" hash="download">
            Get app
          </HashLink>
        </div>
      </header>

      <section className={styles.panel}>
        <div className={styles.copy}>
          <p className="eyebrow">Create account</p>
          <h1 className={`display ${styles.title}`}>
            Join <span className="sticker sticker-lilac">StreamVault</span>
          </h1>
          <p className={`lead ${styles.lead}`}>
            One account for licenses, devices, and download preferences across your studio.
          </p>
          <div className={styles.chips}>
            <span className={styles.chip}>Any file type</span>
            <span className={styles.chip}>Windows desktop</span>
            <span className={styles.chip}>Extension bridge</span>
          </div>
          <AuthPerks />
        </div>

        <div className={styles.formShell}>
          <div className={styles.formHead}>
            <h2>Sign up</h2>
            <p>Takes less than a minute. No credit card.</p>
          </div>
          <RegisterForm />
        </div>
      </section>
    </main>
  );
}
