import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { PageHero } from "@/components/PageHero";
import { SiteHeader } from "@/components/SiteHeader";
import styles from "../marketing.module.css";

export const metadata: Metadata = {
  title: "Account — StreamVault",
  description: "Manage your StreamVault license and devices.",
};

export default function AccountPage() {
  return (
    <>
      <SiteHeader solid />
      <main>
        <PageHero
          eyebrow="Account"
          title={
            <>
              Your license,{" "}
              <span className="sticker">devices</span>, preferences
            </>
          }
          lead="Sign in to view activations and plan details. Full account API wiring comes next."
          actions={
            <>
              <a className="pill pill-ink" href="/login">
                Log in
              </a>
              <a className="pill pill-ghost" href="/#pricing">
                View plans
              </a>
            </>
          }
        />

        <section className={`section ${styles.sectionTight}`}>
          <div className="container">
            <div className={styles.card}>
              <h2 className={styles.h2}>Coming soon</h2>
              <p className={styles.copy}>
                Device list, license renewals, and download history sync will live here
                once auth is connected to the License API.
              </p>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
