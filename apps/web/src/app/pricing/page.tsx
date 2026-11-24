import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { PageHero } from "@/components/PageHero";
import { Pricing } from "@/components/Pricing";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = {
  title: "Pricing — StreamVault",
  description: "Free, Pro, and Lifetime plans for StreamVault.",
};

export default function PricingPage() {
  return (
    <>
      <SiteHeader solid />
      <main>
        <PageHero
          eyebrow="Pricing"
          title={
            <>
              Simple plans.{" "}
              <span className="sticker">Serious</span> downloads.
            </>
          }
          lead="Start free with two concurrent jobs for any file type. Unlock batch, convert, and higher concurrency when you’re ready."
          actions={
            <a className="pill pill-ink" href="/download">
              Download free
            </a>
          }
        />
        <Pricing />
      </main>
      <Footer />
    </>
  );
}
