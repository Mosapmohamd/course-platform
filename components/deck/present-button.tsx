"use client";

import type { RefObject } from "react";
import { Button } from "@/components/ui/button";
import { AR } from "@/lib/strings.ar";

/** Full screen, with the keyboard already inside the deck: no extra click. */
export function PresentButton({ container }: { container: RefObject<HTMLElement | null> }) {
  async function present() {
    const element = container.current;
    if (!element) return;
    try {
      await element.requestFullscreen?.();
    } catch {
      // Refused by the browser: still move focus so the keys work.
    }
    const deck = element.querySelector<HTMLElement>("[data-deck-focus]");
    deck?.focus();
    if (deck instanceof HTMLIFrameElement) deck.contentWindow?.focus();
  }

  return (
    <Button type="button" onClick={present}>
      {AR.viewer.present}
    </Button>
  );
}
