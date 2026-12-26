"use client";

import { useEffect, useState } from "react";
import { syncDeadline } from "./attendance";

// Kept outside the components, so a refresh or a remount does not restart a count.
const deadlines = new Map<string, number>();

/** The milliseconds left of what the server said was msLeft when it rendered. */
export function useRemaining(key: string, msLeft: number): number {
  const [state, setState] = useState<{ key: string; left: number } | null>(null);
  useEffect(() => {
    const deadline = syncDeadline(deadlines.get(key), msLeft, performance.now());
    deadlines.set(key, deadline);
    const update = () => setState({ key, left: Math.max(0, deadline - performance.now()) });
    update();
    const timer = setInterval(update, 250);
    return () => clearInterval(timer);
  }, [key, msLeft]);
  return state?.key === key ? state.left : Math.max(0, msLeft);
}
