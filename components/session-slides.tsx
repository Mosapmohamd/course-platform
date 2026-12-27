"use client";

import { Menu } from "@base-ui/react/menu";
import { Button, buttonVariants } from "@/components/ui/button";
import { textDirection } from "@/lib/direction";
import { AR } from "@/lib/strings.ar";
import { cn } from "@/lib/utils";

export type Deck = { id: string; title: string };

/** The lesson's decks, in the same view the students get: one is a link, several a menu. */
export function SessionSlides({ decks }: { decks: Deck[] }) {
  const look = cn(buttonVariants({ variant: "white", size: "lg" }), "w-full sm:w-auto");
  if (decks.length === 0) return null;
  if (decks.length === 1) {
    return (
      <a href={`/view/${decks[0].id}`} target="_blank" rel="noopener noreferrer" className={look}>
        {AR.control.slides}
      </a>
    );
  }
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger render={<Button variant="white" size="lg" className="w-full sm:w-auto" />}>
        {AR.control.slides}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} align="start" className="z-50">
          <Menu.Popup className="max-w-[calc(100vw-2rem)] min-w-52 rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg">
            {decks.map((deck) => (
              <Menu.LinkItem
                key={deck.id}
                href={`/view/${deck.id}`}
                target="_blank"
                rel="noopener noreferrer"
                closeOnClick
                dir={textDirection(deck.title)}
                className="flex min-h-11 items-center rounded-lg px-3 text-right data-highlighted:bg-muted"
              >
                {deck.title}
              </Menu.LinkItem>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
