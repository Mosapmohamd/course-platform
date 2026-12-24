"use client";

import { useEffect } from "react";

/**
 * A browser may bring a whole earlier document back with the Back button, with
 * the previous account's pages still in it. Load it again from the server.
 */
export function ReloadOnRestore() {
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);
  return null;
}
