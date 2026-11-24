"use client";

import type { MouseEvent, ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { normalizeHash, scrollToHomeHash, stashHomeHash } from "@/lib/homeHash";

type Props = {
  hash: string;
  children: ReactNode;
  className?: string;
};

/** In-page home section link without full reload when already on `/`. */
export function HashLink({ hash, children, className }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const id = normalizeHash(hash);
  const href = `/#${id}`;

  function onClick(e: MouseEvent<HTMLAnchorElement>) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;

    if (pathname === "/") {
      e.preventDefault();
      scrollToHomeHash(id);
      return;
    }

    e.preventDefault();
    stashHomeHash(id);
    router.push("/");
  }

  return (
    <a href={href} className={className} onClick={onClick}>
      {children}
    </a>
  );
}
