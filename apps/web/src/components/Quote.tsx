"use client";

import { Reveal } from "./Reveal";
import styles from "./Quote.module.css";

export function Quote() {
  return (
    <section className={`section ${styles.section}`}>
      <div className="container-narrow">
        <Reveal>
          <blockquote className={styles.quote}>
            <p className="display">
              StreamVault gives you no excuse to skip{" "}
              <span className="sticker">polish</span>
            </p>
            <footer>For indie makers shipping download tools that feel delightful.</footer>
          </blockquote>
        </Reveal>
      </div>
    </section>
  );
}
