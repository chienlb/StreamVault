import type { Metadata } from "next";
import Link from "next/link";
import { Footer } from "@/components/Footer";
import { HashLink } from "@/components/HashLink";
import { PageHero } from "@/components/PageHero";
import { SiteHeader } from "@/components/SiteHeader";
import styles from "../marketing.module.css";
import auth from "../login/login.module.css";

export const metadata: Metadata = {
  title: "Unlock Pro — StreamVault",
  description: "Activate your StreamVault Pro or Lifetime license key.",
};

const perks = [
  { title: "Higher concurrency", copy: "Run more file downloads at once without babysitting the queue." },
  { title: "Batch + URL lists", copy: "Drop a list of direct file links and let StreamVault chew through them." },
  { title: "Convert & schedule", copy: "Convert completed downloads and start new downloads at a scheduled time." },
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
          lead="Get a plan or a trial in your account, then activate its key in the desktop app."
          actions={
            <>
              <HashLink className="pill pill-ink" hash="pricing">
                Compare plans
              </HashLink>
              <HashLink className="pill pill-ghost" hash="download">
                Get the app
              </HashLink>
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
                <p>In StreamVault desktop, open License and paste your Trial, Pro, or Lifetime key.</p>
              </div>
              <Link className="pill pill-ink" href="/account">Open your account</Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
