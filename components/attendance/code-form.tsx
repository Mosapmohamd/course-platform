"use client";

import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { markError, normalizeCode, type Status } from "@/lib/attendance";
import type { ErrorCode } from "@/lib/errors";
import { AR } from "@/lib/strings.ar";
import { createClient } from "@/lib/supabase/client";
import { formatCairo } from "@/lib/time";
import { cn } from "@/lib/utils";

type Stored = { status: string; markedAt: string | null };

// setTimeout fires at once for anything longer.
const LONGEST_TIMER_MS = 2 ** 31 - 1;

export function CodeForm({
  sessionId,
  userId,
  record,
  msUntilEnd,
}: {
  sessionId: string;
  userId: string;
  record: Stored | null;
  msUntilEnd: number;
}) {
  const t = AR.attendance;
  const [code, setCode] = useState("");
  const [error, setError] = useState<ErrorCode | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<Stored | null>(null);
  const [over, setOver] = useState(false);
  const lock = useRef(false);

  // Next.js keeps a page left by a link alive, but runs this.
  useEffect(
    () => () => {
      setCode("");
      setError(null);
    },
    []
  );

  useEffect(() => {
    if (msUntilEnd <= 0 || msUntilEnd > LONGEST_TIMER_MS) return;
    const timer = setTimeout(() => setOver(true), msUntilEnd);
    return () => clearTimeout(timer);
  }, [msUntilEnd]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    const value = normalizeCode(code);
    if (!/^\d{6}$/.test(value)) return setError("wrong_code");

    lock.current = true;
    setSending(true);
    setError(null);
    try {
      const supabase = createClient();
      const marked = await supabase
        .rpc("mark_attendance", { p_session_id: sessionId, p_code: value })
        .abortSignal(AbortSignal.timeout(15_000));
      if (marked.error) return setError(markError(marked.error));
      // What is stored may differ: the admin's choice is never overwritten.
      const stored = await supabase
        .from("attendance")
        .select("marked_at")
        .eq("session_id", sessionId)
        .eq("user_id", userId)
        .maybeSingle();
      setSent({ status: marked.data, markedAt: stored.data?.marked_at ?? null });
    } catch {
      setError("network");
    } finally {
      lock.current = false;
      setSending(false);
    }
  }

  // The page's own data is newer than what this form last heard.
  const shown = record ?? sent;
  if (shown) {
    return (
      <p data-testid="attendance-record" className="flex items-center gap-3">
        {(shown.status === "present" || shown.status === "late") && (
          <span
            aria-hidden="true"
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-full bg-done text-primary-foreground",
              // Only when it has just been recorded, not on every visit.
              sent && "animate-[pop_0.35s_var(--ease)]"
            )}
          >
            <Check className="size-6" strokeWidth={3} />
          </span>
        )}
        <span>
          <span className="font-heading text-lg font-bold">{t.statuses[shown.status as Status]}</span>
          {shown.markedAt && <span className="text-muted-foreground"> · {formatCairo(shown.markedAt)}</span>}
        </span>
      </p>
    );
  }

  const message = error && (
    <p role="alert" className="text-destructive animate-[shake_0.3s_ease]">
      {AR.errors[error]}
    </p>
  );
  if (over || msUntilEnd <= 0) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">{t.ended}</p>
        {message}
      </div>
    );
  }

  return (
    <form onSubmit={send} className="space-y-2">
      <Label htmlFor="attendance-code">{t.field}</Label>
      <div className="flex gap-2">
        <Input
          id="attendance-code"
          dir="ltr"
          inputMode="numeric"
          autoComplete="one-time-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="h-14 min-w-0 flex-1 text-center font-heading text-[1.6rem] font-bold tracking-[0.18em]"
        />
        <Button type="submit" size="lg" disabled={sending}>
          {sending ? t.sending : t.send}
        </Button>
      </div>
      {message}
    </form>
  );
}
