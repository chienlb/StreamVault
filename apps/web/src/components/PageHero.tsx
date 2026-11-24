import type { ReactNode } from "react";
import styles from "./PageHero.module.css";

type Props = {
  eyebrow: string;
  title: ReactNode;
  lead: string;
  actions?: ReactNode;
};

export function PageHero({ eyebrow, title, lead, actions }: Props) {
  return (
    <section className={styles.wrap}>
      <div className={`${styles.blob} ${styles.blobA}`} aria-hidden />
      <div className={`${styles.blob} ${styles.blobB}`} aria-hidden />
      <div className={`container ${styles.inner}`}>
        <span className="eyebrow">{eyebrow}</span>
        <h1 className={`display ${styles.title}`}>{title}</h1>
        <p className={`lead ${styles.lead}`}>{lead}</p>
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </div>
    </section>
  );
}
