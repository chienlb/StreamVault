import type { Metadata } from "next";
import { HomeRedirect } from "@/components/HomeRedirect";

export const metadata: Metadata = {
  title: "Download — StreamVault",
  description: "Get the StreamVault desktop app for Windows. Multi-chunk downloads for any file.",
};

export default function DownloadPage() {
  return <HomeRedirect hash="download" />;
}
