"use client";

import { motion } from "framer-motion";
import styles from "./Nav.module.css";

const links = [
  { href: "#product", label: "Product" },
  { href: "#showcase", label: "Showcase" },
  { href: "#pricing", label: "Pricing" },
];

export function Nav() {
  return (
    <motion.header
      className={styles.nav}
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className={`container ${styles.inner}`}>
        <a href="#" className={styles.logo} aria-label="StreamVault home">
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
          <a className="pill pill-ghost" href="#pricing">
            Log in
          </a>
          <a className="pill pill-ink" href="#pricing">
            Try for free
          </a>
        </div>
      </div>
    </motion.header>
  );
}
