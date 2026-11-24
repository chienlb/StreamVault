"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { normalizeHash, stashHomeHash } from "@/lib/homeHash";

type Props = {
  hash: string;
};

/** Keep legacy marketing routes; soft-navigate to home sections. */
export function HomeRedirect({ hash }: Props) {
  const router = useRouter();

  useEffect(() => {
    stashHomeHash(normalizeHash(hash));
    router.replace("/");
  }, [hash, router]);

  return null;
}
