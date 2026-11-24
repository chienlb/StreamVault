import type { Metadata } from "next";
import { HomeRedirect } from "@/components/HomeRedirect";

export const metadata: Metadata = {
  title: "Pricing — StreamVault",
  description: "Free, Pro, and Lifetime plans for StreamVault.",
};

export default function PricingPage() {
  return <HomeRedirect hash="pricing" />;
}
