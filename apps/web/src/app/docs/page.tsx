import type { Metadata } from "next";
import { HomeRedirect } from "@/components/HomeRedirect";

export const metadata: Metadata = {
  title: "Docs — StreamVault",
  description: "How to install StreamVault, use multi-chunk downloads, and the browser extension.",
};

export default function DocsPage() {
  return <HomeRedirect hash="product" />;
}
