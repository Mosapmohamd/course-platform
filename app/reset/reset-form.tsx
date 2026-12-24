"use client";

import { useState, useTransition } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/password-input";
import { resetPassword } from "@/lib/actions/auth";
import type { ErrorCode } from "@/lib/errors";
import { loadDocument } from "@/lib/leave";
import { AR } from "@/lib/strings.ar";

type ResetFormProps = {
  tokenHash?: string;
};

export function ResetForm({ tokenHash }: ResetFormProps) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<ErrorCode | null>(null);
  const [isSending, startTransition] = useTransition();
  const [leaving, setLeaving] = useState(false);
  const isPending = isSending || leaving;

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        const result = await resetPassword(tokenHash ?? "", password);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setLeaving(true);
        loadDocument(result.data.to);
      } catch {
        setError("unexpected");
      }
    });
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle className="text-xl">{AR.reset.heading}</CardTitle>
        <CardDescription>{AR.reset.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!tokenHash && (
          <Alert variant="destructive">
            <AlertDescription>{AR.reset.missingToken}</AlertDescription>
          </Alert>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{AR.errors[error]}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="reset-password">{AR.fields.newPassword}</Label>
            <PasswordInput
              id="reset-password"
              name="password"
              value={password}
              onChange={setPassword}
              autoComplete="new-password"
              describedBy="reset-password-hint"
              disabled={isPending || !tokenHash}
            />
            <p
              id="reset-password-hint"
              className="text-xs text-muted-foreground"
            >
              {AR.fields.passwordHint}
            </p>
          </div>

          <Button
            type="submit"
            className="w-full"
            disabled={isPending || !tokenHash}
          >
            {isPending ? AR.reset.submitting : AR.reset.submit}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
