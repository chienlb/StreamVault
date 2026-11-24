"use client";

import Link from "next/link";
import { BrandLogo } from "./BrandLogo";
import { HashLink } from "./HashLink";
import styles from "./Footer.module.css";

export function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={`container ${styles.inner}`}>
        <div className={styles.brand}>
          <BrandLogo />
          <p>Any-file desktop downloads with SaaS licensing. Built to feel light.</p>
        </div>
        <div className={styles.cols}>
          <div>
            <h4>Product</h4>
            <HashLink hash="product">Features</HashLink>
            <HashLink hash="download">Download</HashLink>
            <HashLink hash="pricing">Pricing</HashLink>
            <Link href="/unlock-pro">Unlock Pro</Link>
          </div>
          <div>
            <h4>Company</h4>
            <HashLink hash="product">Docs</HashLink>
            <Link href="/account">Account</Link>
            <Link href="/login">Log in</Link>
            <Link href="/register">Sign up</Link>
          </div>
          <div>
            <h4>Dev keys</h4>
            <span>SV-TRIAL-DEV-0001</span>
            <span>SV-PRO-DEV-0001</span>
            <span>SV-LIFE-DEV-0001</span>
          </div>
        </div>
      </div>
      <div className={styles.bar}>
        <div className="container">
          <span>© {new Date().getFullYear()} StreamVault</span>
          <span>Made with oversized type & soft lavender</span>
        </div>
      </div>
    </footer>
  );
}
