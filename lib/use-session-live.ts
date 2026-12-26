"use client";

import { useEffect, useRef } from "react";
import { createLivePoller } from "@/lib/live-poller";
import { createClient } from "@/lib/supabase/client";

/**
 * Calls onChange when what this person can see in the session differs from
 * renderedHash, the hash the page was rendered with. Next.js keeps a page left by
 * a link alive but runs the cleanup, so polling stops until it is shown again.
 */
export function useSessionLive(sessionId: string, renderedHash: string | null, onChange: () => void) {
  const hash = useRef(renderedHash);
  const changed = useRef(onChange);
  useEffect(() => {
    hash.current = renderedHash;
    changed.current = onChange;
  });

  useEffect(() => {
    const supabase = createClient();
    const poller = createLivePoller({
      fetchHash: async () => {
        const { data, error } = await supabase
          .rpc("session_pulse", { p_session_id: sessionId })
          // A request that never answers would otherwise stop all the later ones.
          .abortSignal(AbortSignal.timeout(15_000));
        if (error) throw error;
        return data;
      },
      renderedHash: () => hash.current,
      onChange: () => changed.current(),
      isVisible: () => document.visibilityState === "visible",
    });
    const wake = () => {
      if (document.visibilityState === "visible") poller.wake();
    };
    document.addEventListener("visibilitychange", wake);
    poller.start();
    return () => {
      document.removeEventListener("visibilitychange", wake);
      poller.stop();
    };
  }, [sessionId]);
}
