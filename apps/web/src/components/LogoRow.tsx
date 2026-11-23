"use client";

import { Reveal } from "./Reveal";
import styles from "./LogoRow.module.css";

const logos = ["Studio North", "Frame Lab", "Pixel Bay", "Orbit Edit", "Nova Cut", "Lumen Works"];

export function LogoRow() {
  return (
    <section className={styles.section}>
      <div className="container">
        <Reveal>
          <p className={styles.caption}>Built for indie studios shipping download tools</p>
          <div className={styles.row}>
            {logos.map((name) => (
              <span key={name}>{name}</span>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
