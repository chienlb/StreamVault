"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { BrandLogo } from "./BrandLogo";
import { HashLink } from "./HashLink";
import { PromoBanner } from "./PromoBanner";
import styles from "./Nav.module.css";

const sectionLinks = [
  { hash: "product", label: "Features" },
  { hash: "download", label: "Download" },
  { hash: "pricing", label: "Pricing" },
];

type Props = {
  solid?: boolean;
};

export function SiteHeader({ solid }: Props) {
  return (
    <div className={styles.chrome}>
      <PromoBanner />
      <motion.header
        className={`${styles.nav} ${solid ? styles.solid : ""}`}
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className={`container ${styles.inner}`}>
          <Link href="/" className={styles.logo} aria-label="StreamVault home">
            <BrandLogo />
          </Link>
          <nav className={styles.links} aria-label="Primary">
            {sectionLinks.map((l) => (
              <HashLink key={l.hash} hash={l.hash}>
                {l.label}
              </HashLink>
            ))}
            <Link href="/unlock-pro">Unlock Pro</Link>
          </nav>
          <div className={styles.actions}>
            <Link className="pill pill-ghost" href="/login">
              Log in
            </Link>
            <Link className="pill pill-lavender" href="/register">
              Sign up
            </Link>
          </div>
        </div>
      </motion.header>
    </div>
  );
}
