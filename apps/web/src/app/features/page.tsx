import type { Metadata } from "next";
import { HomeRedirect } from "@/components/HomeRedirect";

export const metadata: Metadata = {
  title: "Features — StreamVault",
  description: "Multi-chunk downloads for any file type, site extraction, resume, and freemium licensing.",
};

export default function FeaturesPage() {
  return <HomeRedirect hash="product" />;
}
