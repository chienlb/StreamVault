import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { PageHero } from "@/components/PageHero";
import { SiteHeader } from "@/components/SiteHeader";
import styles from "../marketing.module.css";

export const metadata: Metadata = {
  title: "Docs — StreamVault",
  description: "How to install StreamVault, use multi-chunk downloads, and the browser extension.",
};

const sections = [
  {
    id: "install",
    title: "Install desktop",
    body: "Download the Windows build, keep WebView2 updated, and launch StreamVault. The bridge listens on 127.0.0.1:17832 for the extension.",
  },
  {
    id: "multipart",
    title: "Multi-chunk downloads",
    body: "Direct file URLs that support HTTP Range are split into parallel parts (2–16) based on size. Works for mp4, zip, pdf, iso, and other binaries — not only video.",
  },
  {
    id: "sites",
    title: "Site pages",
    body: "Paste a YouTube / TikTok / news page when you need site extraction. StreamVault uses yt-dlp (and FFmpeg when needed). Direct file links use the multi-chunk HTTP engine instead.",
  },
  {
    id: "extension",
    title: "Browser extension",
    body: "Load apps/extension as an unpacked Chrome/Edge extension. Open a page with downloadable files or media, then Send to StreamVault. Only the active tab’s captures are listed.",
  },
  {
    id: "license",
    title: "License keys",
    body: "Dev keys: SV-PRO-DEV-0001 and SV-LIFE-DEV-0001. Activate inside the desktop app against your License API.",
  },
];

export default function DocsPage() {
  return (
    <>
      <SiteHeader solid />
      <main>
        <PageHero
          eyebrow="Docs"
          title={
            <>
              Get from zero to{" "}
              <span className="sticker sticker-lilac">downloading</span>
            </>
          }
          lead="Short guides for install, multi-chunk downloads for any file, site extraction, and the capture extension."
        />

        <section className={`section ${styles.sectionTight}`}>
          <div className={`container ${styles.docList}`}>
            {sections.map((s) => (
              <article key={s.id} id={s.id} className={styles.docItem}>
                <h2 className={styles.h2}>{s.title}</h2>
                <p className={styles.copy}>{s.body}</p>
              </article>
            ))}
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
