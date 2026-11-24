"use client";

import { Reveal } from "./Reveal";
import styles from "./LogoRow.module.css";

const logos = ["Studio North", "Frame Lab", "Pixel Bay", "Orbit Edit", "Nova Cut", "Lumen Works"];

export function LogoRow() {
  return (
    <section className={styles.section}>
      <div className="container">
        <Reveal>
          <p className={styles.caption}>
            Built for anyone pulling big files — video, zip, pdf, and more
          </p>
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
