"use client";

import { useEffect, useRef, useState } from "react";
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
        <p data-testid="late-warning" className="text-sm font-medium text-amber-800">
          {t.lateNow}
        </p>
      )}
      <CodeControls sessionId={sessionId} latest={latest} />
      <p data-testid="attendance-counts" className="text-sm font-medium">
        {([...STATUSES, "none"] as const).map((s) => `${t.statuses[s]}: ${counts[s]}`).join(" · ")}
      </p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{AR.activities.noStudents}</p>
      ) : (
        <ul className="divide-y rounded-2xl border">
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
      {latest && !open && <p className="text-sm font-medium">{t.expired}</p>}
      {open && (
        <div className="flex flex-wrap items-baseline gap-3">
          <span dir="ltr" data-testid="attendance-code" className="font-heading text-4xl font-bold tracking-widest text-primary">
            {latest.code}
          </span>
          <span dir="ltr" data-testid="attendance-left" className="text-lg tabular-nums">
            {formatLeft(left)}
          </span>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={pending} onClick={() => run(() => startAttendance(sessionId))}>
          {latest ? t.restart : t.start}
        </Button>
        {open && (
          <>
            <Button type="button" size="sm" variant="outline" onClick={() => setShowing(true)}>
              {t.show}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => copy(latest.code)}>
              {t.copy}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => run(() => endAttendance(sessionId))}
            >
              {t.end}
            </Button>
          </>
        )}
      </div>
      {copied === "copied" && (
        <p role="status" className="text-sm text-muted-foreground">
          {AR.admin.copied}
        </p>
      )}
      {copied === "refused" && <p className="text-sm">{AR.messages.copyManually}</p>}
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
      className="on-blue fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-primary px-4 text-white"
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
          className="h-full origin-right bg-white transition-transform duration-1000 ease-linear"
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
  const { run, pending, message } = useAction();
  return (
    <li data-testid="attendance-row" className="min-w-0 space-y-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span dir={textDirection(row.name)} className="text-right min-w-0 break-words text-sm font-medium">
          {row.name}
        </span>
        <span className="text-sm">
          <span data-testid="attendance-status">{t.statuses[row.status ?? "none"]}</span>
          {row.source && <span className="text-sm text-muted-foreground"> · {t.sources[row.source]}</span>}
          {row.removed && <span className="text-sm text-muted-foreground"> · {AR.activities.removed}</span>}
        </span>
      </div>
      {!row.removed && (
        <div className="flex flex-wrap gap-1.5">
          {STATUSES.map((status) => (
            <Button
              key={status}
              type="button"
              size="sm"
              variant={row.status === status ? "default" : "outline"}
              aria-pressed={row.status === status}
              disabled={pending}
              onClick={() => run(() => setAttendance(sessionId, row.userId, status))}
            >
              {t.statuses[status]}
            </Button>
          ))}
        </div>
      )}
      {message}
    </li>
  );
}
