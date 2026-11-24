"use client";

import { motion } from "framer-motion";
import styles from "./Nav.module.css";

const links = [
  { href: "/features", label: "Features" },
  { href: "/download", label: "Download" },
  { href: "/pricing", label: "Pricing" },
  { href: "/unlock-pro", label: "Unlock Pro" },
];

type Props = {
  solid?: boolean;
};

export function SiteHeader({ solid }: Props) {
  return (
    <motion.header
      className={styles.nav}
      style={solid ? { background: "rgba(255,255,255,0.94)" } : undefined}
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className={`container ${styles.inner}`}>
        <a href="/" className={styles.logo} aria-label="StreamVault home">
          Stream<span>Vault</span>
        </a>
        <nav className={styles.links} aria-label="Primary">
          {links.map((l) => (
            <a key={l.href} href={l.href}>
              {l.label}
            </a>
          ))}
        </nav>
        <div className={styles.actions}>
          <a className="pill pill-ghost" href="/login">
            Log in
          </a>
          <a className="pill pill-lavender" href="/register">
            Sign up
          </a>
        </div>
      </div>
    </motion.header>
  );
}
