import { Download } from "@/components/Download";
import { Features } from "@/components/Features";
import { FinalCta } from "@/components/FinalCta";
import { Footer } from "@/components/Footer";
import { Hero } from "@/components/Hero";
import { HomeHashScroll } from "@/components/HomeHashScroll";
import { LogoRow } from "@/components/LogoRow";
import { Nav } from "@/components/Nav";
import { Pricing } from "@/components/Pricing";
import { Quote } from "@/components/Quote";
import { Showcase } from "@/components/Showcase";

export default function HomePage() {
  return (
    <>
      <Nav />
      <HomeHashScroll />
      <main>
        <Hero />
        <LogoRow />
        <Showcase />
        <Features />
        <Quote />
        <Pricing />
        <Download />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
