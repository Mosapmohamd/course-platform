"use client";

import type { RefObject } from "react";
import { Button } from "@/components/ui/button";
import { AR } from "@/lib/strings.ar";

/** Puts the keyboard inside the deck, if this container holds one by now. */
export function focusDeck(container: ParentNode) {
  const deck = container.querySelector<HTMLElement>("[data-deck-focus]");
  deck?.focus();
  if (deck instanceof HTMLIFrameElement) deck.contentWindow?.focus();
}

/** For a deck that finished loading after Present was already pressed. */
export function focusIfPresenting(deck: HTMLElement) {
  const fullscreen = document.fullscreenElement;
  if (fullscreen?.contains(deck)) focusDeck(fullscreen);
}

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
    focusDeck(element);
  }

  return (
    <Button type="button" onClick={present}>
      {AR.viewer.present}
    </Button>
  );
}
