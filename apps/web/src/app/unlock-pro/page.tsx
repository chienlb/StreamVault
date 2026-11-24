import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { PageHero } from "@/components/PageHero";
import { SiteHeader } from "@/components/SiteHeader";
import { UnlockProForm } from "@/components/UnlockProForm";
import styles from "../marketing.module.css";
import auth from "../login/login.module.css";

export const metadata: Metadata = {
  title: "Unlock Pro — StreamVault",
  description: "Activate your StreamVault Pro or Lifetime license key.",
};

const perks = [
  { title: "Higher concurrency", copy: "Run more file downloads at once without babysitting the queue." },
  { title: "Batch + URL lists", copy: "Drop a list of direct file links and let StreamVault chew through them." },
  { title: "Convert & schedule", copy: "Pro gates for media convert, schedules, and speed limits." },
];

export default function UnlockProPage() {
  return (
    <>
      <SiteHeader solid />
      <main>
        <PageHero
          eyebrow="Upgrade"
          title={
            <>
              Unlock <span className="sticker sticker-lilac">Pro</span> in one key
            </>
          }
          lead="Paste your license key to activate Pro or Lifetime. Then use the same key in the desktop app on your PC."
          actions={
            <>
              <a className="pill pill-ink" href="/#pricing">
                Compare plans
              </a>
              <a className="pill pill-ghost" href="/#download">
                Get the app
              </a>
            </>
          }
        />

        <section className={`section ${styles.sectionTight}`}>
          <div className={`container ${styles.unlockLayout}`}>
            <div className={styles.unlockCopy}>
              <h2 className={styles.h2}>What you get</h2>
              <ul className={auth.perks}>
                {perks.map((p) => (
                  <li key={p.title} className={auth.perk}>
                    <span className={auth.perkMark} aria-hidden />
                    <div>
                      <strong>{p.title}</strong>
                      <p>{p.copy}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <p className={styles.meta}>
                After unlock, open StreamVault desktop → License → paste the same key.
              </p>
            </div>

            <div className={auth.formShell}>
              <div className={auth.formHead}>
                <h2>Activate license</h2>
                <p>Works with Pro and Lifetime keys from your account or soft launch.</p>
              </div>
              <UnlockProForm />
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
