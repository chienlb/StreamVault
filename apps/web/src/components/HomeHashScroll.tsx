"use client";

import { useEffect } from "react";
import { scrollToHomeHash, takeStashedHomeHash } from "@/lib/homeHash";

/** Apply hash scroll after soft navigations to `/` without remount flash loops. */
export function HomeHashScroll() {
  useEffect(() => {
    const stashed = takeStashedHomeHash();
    const fromUrl = window.location.hash.replace(/^#/, "");
    const id = stashed || fromUrl;
    if (!id) return;

    const run = () => scrollToHomeHash(id, "smooth");
    // Wait a tick for layout/fonts so section offsets are stable.
    const t = window.setTimeout(run, 50);
    return () => window.clearTimeout(t);
  }, []);

  return null;
}
