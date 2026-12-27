"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { endAttendance, setAttendance, startAttendance } from "@/lib/actions/attendance";
import { formatLeft, OPEN_FOR_MS, STATUSES, type RosterRow, type Status } from "@/lib/attendance";
import { textDirection } from "@/lib/direction";
import type { ActionResult, ErrorCode } from "@/lib/errors";
import { AR } from "@/lib/strings.ar";
import { useRemaining } from "@/lib/use-remaining";

/** One request at a time: a second tap while it runs does nothing. */
function useAction() {
  const lock = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);
  // Next.js keeps a page left by a link alive, but runs this.
  useEffect(() => () => setError(null), []);

  async function run(action: () => Promise<ActionResult<unknown>>) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await action();
      if (!result.ok) setError(result.error);
    } catch {
      setError("unexpected");
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  const message = error && (
    <p role="alert" className="text-destructive">
      {AR.errors[error]}
    </p>
  );
  return { run, pending, message };
}

export function AttendanceAdmin({
  sessionId,
  window: latest,
  lateAt,
  msUntilLate,
  rows,
  counts,
}: {
  sessionId: string;
  window: { code: string; closesAt: string; msLeft: number } | null;
  lateAt: string;
  msUntilLate: number;
  rows: RosterRow[];
  counts: Record<Status | "none", number>;
}) {
  const late = useRemaining(`late:${sessionId}:${lateAt}`, msUntilLate) <= 0;
  const t = AR.attendance;

  return (
    <section data-testid="attendance-admin" className="min-w-0 space-y-3">
      <h2 className="text-xl font-bold">{t.heading}</h2>
      <p data-testid="late-info" className="text-sm text-muted-foreground">
        {t.lateAfter} {lateAt}
      </p>
      {late && (
        <p data-testid="late-warning" className="text-sm font-medium text-warning">
          {t.lateNow}
        </p>
      )}
      <CodeControls sessionId={sessionId} latest={latest} />
      <p data-testid="attendance-counts" className="flex flex-wrap gap-x-4">
        {([...STATUSES, "none"] as const).map((s, index) => (
          <span key={s}>
            {index > 0 && <span className="sr-only"> · </span>}
            {t.statuses[s]}: <b className="font-heading text-lg">{counts[s]}</b>
          </span>
        ))}
      </p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{AR.activities.noStudents}</p>
      ) : (
        <ul className="divide-y border-y">
          {rows.map((row) => (
            <Row key={row.userId} sessionId={sessionId} row={row} />
          ))}
        </ul>
      )}
    </section>
  );
}

function CodeControls({
  sessionId,
  latest,
}: {
  sessionId: string;
  latest: { code: string; closesAt: string; msLeft: number } | null;
}) {
  const t = AR.attendance;
  const { run, pending, message } = useAction();
  const left = useRemaining(
    latest ? `code:${sessionId}:${latest.code}:${latest.closesAt}` : `code:${sessionId}`,
    latest?.msLeft ?? 0
  );
  const open = latest !== null && left > 0;
  const [showing, setShowing] = useState(false);
  const [copied, setCopied] = useState<"copied" | "refused" | null>(null);
  useEffect(
    () => () => {
      setShowing(false);
      setCopied(null);
    },
    []
  );

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied("copied");
    } catch {
      setCopied("refused");
    }
  }

  return (
    <div className="space-y-2">
      <div className="on-blue space-y-3 rounded-2xl bg-primary p-5 text-center text-primary-foreground">
        {latest && !open && <p className="font-medium">{t.expired}</p>}
        {open && (
          <div>
            <span dir="ltr" data-testid="attendance-code" className="block font-heading text-[clamp(2.1rem,6vw,2.9rem)] font-bold tracking-widest">
              {latest.code}
            </span>
            <span dir="ltr" data-testid="attendance-left" className="text-lg tabular-nums">
              {formatLeft(left)}
            </span>
          </div>
        )}
        <div className="flex flex-wrap justify-center gap-2">
          {open && (
            <Button type="button" variant="white" onClick={() => setShowing(true)}>
              {t.show}
            </Button>
          )}
          <Button type="button" variant={open ? "deep" : "white"} disabled={pending} onClick={() => run(() => startAttendance(sessionId))}>
            {latest ? t.restart : t.start}
          </Button>
          {open && (
            <>
              <Button type="button" variant="deep" onClick={() => copy(latest.code)}>
                {t.copy}
              </Button>
              <Button type="button" variant="deep" disabled={pending} onClick={() => run(() => endAttendance(sessionId))}>
                {t.end}
              </Button>
            </>
          )}
        </div>
        {copied === "copied" && (
          <p role="status" className="text-sm">
            {AR.admin.copied}
          </p>
        )}
        {copied === "refused" && <p className="text-sm">{AR.messages.copyManually}</p>}
      </div>
      {message}
      {showing && latest && (
        <CodeScreen code={latest.code} left={left} onClose={() => setShowing(false)} />
      )}
    </div>
  );
}

/** Shared in the meeting: only the code and the time left, over everything else. */
function CodeScreen({ code, left, onClose }: { code: string; left: number; onClose: () => void }) {
  const screen = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const element = screen.current!;
    // Not every browser has it (iPhone); the fixed layer covers the page anyway.
    element.requestFullscreen?.().catch(() => {});
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close.current();
    // Leaving the browser's full screen with Esc sends no key event.
    const onChange = () => !document.fullscreenElement && close.current();
    document.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onChange);
      if (document.fullscreenElement === element) document.exitFullscreen().catch(() => {});
    };
  }, []);

  return (
    <div
      ref={screen}
      data-testid="code-screen"
      className="on-blue fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-primary px-4 text-primary-foreground"
    >
      {/* Spans with nothing between them: the code still reads and copies as one number. */}
      <p dir="ltr" className="font-heading leading-none font-extrabold" style={{ fontSize: "min(17vw, 36vh)" }}>
        {Array.from(code, (digit, index) => (
          <span key={`${index}:${digit}`} className="mx-[0.03em] inline-block animate-[tick_0.32s_var(--ease)]">
            {digit}
          </span>
        ))}
      </p>
      <p dir="ltr" className="font-heading font-bold tabular-nums" style={{ fontSize: "min(10vw, 15vh)" }}>
        {left > 0 ? formatLeft(left) : AR.attendance.expired}
      </p>
      <div aria-hidden="true" className="h-3 w-[min(70vw,620px)] overflow-hidden rounded-full bg-primary-hover">
        <div
          className="h-full origin-right bg-primary-foreground transition-transform duration-1000 ease-linear"
          style={{ transform: `scaleX(${Math.max(0, Math.min(1, left / OPEN_FOR_MS))})` }}
        />
      </div>
      <Button type="button" variant="deep" className="absolute top-3 start-3" onClick={onClose}>
        {AR.attendance.close}
      </Button>
    </div>
  );
}

function Row({ sessionId, row }: { sessionId: string; row: RosterRow }) {
  const t = AR.attendance;
  // Shown at once, and put back by React if the save does not change the row.
  const [shown, setShown] = useOptimistic(row.status);
  const [, startTransition] = useTransition();
  const [error, setError] = useState<ErrorCode | null>(null);
  useEffect(() => () => setError(null), []);

  // Not locked while saving: a disabled control loses the focus, and Next.js
  // sends one page's actions one after another, so the last choice wins.
  function choose(status: Status) {
    setError(null);
    startTransition(async () => {
      setShown(status);
      try {
        const result = await setAttendance(sessionId, row.userId, status);
        if (!result.ok) setError(result.error);
      } catch {
        setError("unexpected");
      }
    });
  }

  return (
    <li data-testid="attendance-row" className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
      <div className="min-w-0 flex-1 basis-32 text-sm leading-5 max-[420px]:basis-full">
        <p dir={textDirection(row.name)} className="text-right font-medium [overflow-wrap:anywhere]">
          {row.name}
        </p>
        <p className="text-muted-foreground empty:hidden">
          {/* The control already shows the state; the words are for "not yet" and the removed. */}
          <span data-testid="attendance-status" className={row.status && !row.removed ? "sr-only" : undefined}>
            {t.statuses[row.status ?? "none"]}
          </span>
          {row.source && <span> {t.sources[row.source]}</span>}
          {row.removed && <span> · {AR.activities.removed}</span>}
        </p>
      </div>
      {!row.removed && (
        <div
          role="radiogroup"
          aria-label={`${t.groupLabel} ${row.name}`}
          className="flex overflow-hidden rounded-[10px] border-2 border-input max-[420px]:w-full"
        >
          {STATUSES.map((status) => (
            <label
              key={status}
              className="relative flex min-h-11 min-w-12 flex-1 items-center justify-center border-input px-2 text-sm not-first:border-s has-checked:bg-primary has-checked:font-bold has-checked:text-primary-foreground has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-ring has-checked:has-focus-visible:outline-primary-foreground"
            >
              <input
                type="radio"
                name={`attendance-${sessionId}-${row.userId}`}
                value={status}
                checked={shown === status}
                // On click, so choosing the state a student already has still records it as manual.
                onClick={() => choose(status)}
                onChange={() => {}}
                className="absolute inset-0 m-0 cursor-pointer appearance-none opacity-0"
              />
              {t.statuses[status]}
            </label>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="w-full text-sm text-destructive">
          {t.saveFailed} {error !== "unexpected" && AR.errors[error]}
        </p>
      )}
    </li>
  );
}
