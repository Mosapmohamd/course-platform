"use client";

import { countdown, countdownKeys } from "@/lib/countdown";
import { AR } from "@/lib/strings.ar";
import { useRemaining } from "@/lib/use-remaining";

export type Clock = {
  sessionId: string;
  startsAt: string;
  endsAt: string;
  msToStart: number;
  msToEnd: number;
};

/** The session's time left by the server's clock, not the phone's. */
export function useCountdown({ sessionId, startsAt, endsAt, msToStart, msToEnd }: Clock) {
  const keys = countdownKeys(sessionId, startsAt, endsAt);
  const start = useRemaining(keys.start, msToStart);
  const end = useRemaining(keys.end, msToEnd);
  return countdown(start, end);
}

/** The header's right-hand column: a clock before the session, a live mark during it. */
export function Countdown({ endsLabel, ...clock }: Clock & { endsLabel: string }) {
  const left = useCountdown(clock);
  const t = AR.countdown;

  return (
    <div data-testid="countdown" className="min-w-0">
      {/* Announced once when it changes; the digits below never are. */}
      <div role="status">
        {left.phase === "running" && (
          <>
            <p className="flex items-center gap-3 font-heading text-2xl font-bold">
              <span aria-hidden="true" className="live-dot" />
              {t.running}
            </p>
            <p className="pt-1">{endsLabel}</p>
          </>
        )}
        {left.phase === "over" && <p className="font-heading text-xl font-bold">{t.over}</p>}
      </div>
      {left.phase === "before" && (
        <div role="timer" aria-label={t.label}>
          <p className="pb-2 text-sm">{t.label}</p>
          <div dir="ltr" className="grid max-w-sm grid-cols-4 gap-2">
            {(["days", "hours", "minutes", "seconds"] as const).map((unit) => (
              <div key={unit} className="overflow-hidden rounded-xl bg-primary-hover py-2 text-center">
                <span
                  key={left[unit]}
                  dir="ltr"
                  data-unit={unit}
                  className="block font-heading text-2xl font-bold tabular-nums animate-[tick_0.32s_var(--ease)]"
                >
                  {String(left[unit]).padStart(2, "0")}
                </span>
                <span className="text-xs">{t.units[unit]}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
