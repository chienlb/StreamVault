import type { Metadata } from "next";
import { AccountPanel } from "@/components/AccountPanel";
import { Footer } from "@/components/Footer";
import { PageHero } from "@/components/PageHero";
import { SiteHeader } from "@/components/SiteHeader";
import styles from "../marketing.module.css";
import auth from "../login/login.module.css";

export const metadata: Metadata = {
  title: "Account — StreamVault",
  description: "Manage your StreamVault profile, licenses and devices.",
};

export default function AccountPage() {
  return (
    <>
      <SiteHeader solid />
      <main>
        <PageHero eyebrow="Account" title="Your StreamVault account" lead="Manage your profile, licenses and devices." />
        <section className={`section ${styles.sectionTight}`}>
          <div className="container">
            <div className={auth.formShell}><AccountPanel /></div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
