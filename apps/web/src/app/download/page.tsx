import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { PageHero } from "@/components/PageHero";
import { SiteHeader } from "@/components/SiteHeader";
import styles from "../marketing.module.css";

export const metadata: Metadata = {
  title: "Download — StreamVault",
  description: "Get the StreamVault desktop app for Windows. Multi-chunk downloads for any file.",
};

export default function DownloadPage() {
  return (
    <>
      <SiteHeader solid />
      <main>
        <PageHero
          eyebrow="Desktop app"
          title={
            <>
              Download without the{" "}
              <span className="sticker sticker-lilac">wait</span>
            </>
          }
          lead="Windows build with multi-chunk HTTP for any file (up to 16 parts), yt-dlp for site pages, and a local extension bridge."
          actions={
            <>
              <a className="pill pill-ink" href="#windows">
                Download for Windows
              </a>
              <a className="pill pill-ghost" href="/docs">
                Read the docs
              </a>
            </>
          }
        />

        <section id="windows" className={`section ${styles.sectionTight}`}>
          <div className="container">
            <div className={styles.grid2}>
              <article className={styles.card}>
                <h2 className={styles.h2}>Windows</h2>
                <p className={styles.copy}>
                  StreamVault.exe — Wails + WebView2. Multi-chunk Range downloads for
                  mp4, zip, pdf, iso, and more.
                </p>
                <a className="pill pill-lavender" href="/login">
                  Get installer
                </a>
                <p className={styles.meta}>Requires Windows 10+ · WebView2</p>
              </article>
              <article className={styles.card}>
                <h2 className={styles.h2}>Browser extension</h2>
                <p className={styles.copy}>
                  Capture file and media URLs on the active tab and send them to the
                  desktop bridge on localhost.
                </p>
                <a className="pill pill-ghost" href="/docs#extension">
                  Setup guide
                </a>
                <p className={styles.meta}>Chrome / Edge MV3</p>
              </article>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
