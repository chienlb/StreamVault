import type { Metadata } from "next";
import { Features } from "@/components/Features";
import { Footer } from "@/components/Footer";
import { PageHero } from "@/components/PageHero";
import { SiteHeader } from "@/components/SiteHeader";
import styles from "../marketing.module.css";

export const metadata: Metadata = {
  title: "Features — StreamVault",
  description:
    "Multi-chunk downloads for any file type, site extraction, resume, and freemium licensing.",
};

export default function FeaturesPage() {
  return (
    <>
      <SiteHeader solid />
      <main>
        <PageHero
          eyebrow="Product"
          title={
            <>
              Built for speed, not{" "}
              <span className="sticker sticker-cyan">drama</span>
            </>
          }
          lead="Parallel HTTP chunks for video, zip, pdf, iso, and more — plus yt-dlp for site pages, pause/resume, and licenses that stay out of the way."
        />

        <Features />

        <section className={`section ${styles.sectionTight}`}>
          <div className="container">
            <div className={styles.grid3}>
              <article className={styles.card}>
                <h3 className={styles.h3}>Up to 16 chunks</h3>
                <p className={styles.copy}>
                  Adaptive part count by file size. Servers with Accept-Ranges fly.
                </p>
              </article>
              <article className={styles.card}>
                <h3 className={styles.h3}>Any file</h3>
                <p className={styles.copy}>
                  Video, audio, archives, documents, disk images — same HTTP engine.
                </p>
              </article>
              <article className={styles.card}>
                <h3 className={styles.h3}>Site pages</h3>
                <p className={styles.copy}>
                  YouTube, TikTok, and news pages via yt-dlp when a direct URL isn’t enough.
                </p>
              </article>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
