export const POLL_MS = 10_000;

/**
 * Asks for the session's hash every ten seconds, only while the tab is visible,
 * never twice at once. It compares with the hash of what is on screen, so a
 * change made while the page loaded, or a refresh that did not arrive, is seen.
 */
export function createLivePoller({
  fetchHash,
  renderedHash,
  onChange,
  isVisible,
  intervalMs = POLL_MS,
}: {
  fetchHash: () => Promise<string | null>;
  renderedHash: () => string | null;
  onChange: () => void;
  isVisible: () => boolean;
  intervalMs?: number;
}) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let stopped = false;
  // For a page that rendered without a hash: ask for one refresh per answer.
  let asked: string | null | undefined;

  async function tick() {
    if (stopped || running) return;
    clearTimeout(timer);
    if (isVisible()) {
      running = true;
      try {
        const hash = await fetchHash();
        const rendered = renderedHash();
        const changed = rendered === null ? hash !== null && hash !== asked : hash !== rendered;
        if (!stopped && changed) {
          asked = hash;
          onChange();
        }
      } catch {
        // Offline or refused: the next turn tries again.
      }
      running = false;
    }
    if (!stopped) timer = setTimeout(tick, intervalMs);
  }

  return {
    start() {
      stopped = false;
      void tick();
    },
    wake() {
      void tick();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
