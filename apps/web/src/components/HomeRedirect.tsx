"use client";

import { useEffect } from "react";

type Props = {
  hash: string;
};

/** Keep legacy marketing routes; send them to home sections. */
export function HomeRedirect({ hash }: Props) {
  useEffect(() => {
    const target = hash.startsWith("#") ? `/${hash}` : `/#${hash}`;
    window.location.replace(target);
  }, [hash]);

  return null;
}
