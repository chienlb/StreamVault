import styles from "../app/login/login.module.css";

const defaultPerks = [
  { title: "Multi-chunk downloads", copy: "Up to 16 parallel streams for any file." },
  { title: "Site + direct links", copy: "YouTube, TikTok, news pages, and CDN files." },
  { title: "License on your device", copy: "Activate Free / Pro / Lifetime in the app." },
];

type Props = {
  perks?: { title: string; copy: string }[];
};

export function AuthPerks({ perks = defaultPerks }: Props) {
  return (
    <ul className={styles.perks}>
      {perks.map((p) => (
        <li key={p.title} className={styles.perk}>
          <span className={styles.perkMark} aria-hidden />
          <div>
            <strong>{p.title}</strong>
            <p>{p.copy}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
