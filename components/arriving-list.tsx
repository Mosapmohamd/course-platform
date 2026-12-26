"use client";

import { useState } from "react";

/**
 * Slides in what was not there when the list first showed. The class goes once
 * it has run, so showing the page again or a later refresh does not replay it.
 */
export function ArrivingList({ items }: { items: { id: string; node: React.ReactNode }[] }) {
  const [first] = useState(() => new Set(items.map((item) => item.id)));
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());

  return items.map(({ id, node }) => (
    <div
      key={id}
      className={first.has(id) || done.has(id) ? undefined : "arrive"}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) setDone((ids) => new Set(ids).add(id));
      }}
    >
      <div>{node}</div>
    </div>
  ));
}
