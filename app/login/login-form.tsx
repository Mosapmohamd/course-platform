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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/password-input";
import { signIn } from "@/lib/actions/auth";
import type { ErrorCode } from "@/lib/errors";
import { loadDocument } from "@/lib/leave";
import { AR } from "@/lib/strings.ar";

type LoginFormProps = {
  next?: string;
  resetSuccess?: boolean;
};

export function LoginForm({ next, resetSuccess }: LoginFormProps) {
  const [email, setEmail] = useState("");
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
        const result = await signIn({ email, password }, next);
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
        <CardTitle className="text-xl">{AR.login.heading}</CardTitle>
        <CardDescription>{AR.login.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {resetSuccess && (
          <Alert>
            <AlertDescription>{AR.login.resetSuccess}</AlertDescription>
          </Alert>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{AR.errors[error]}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="login-email">{AR.fields.email}</Label>
            <Input
              id="login-email"
              name="email"
              type="email"
              dir="ltr"
              autoComplete="email"
              placeholder={AR.fields.emailPlaceholder}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isPending}
              className="text-left"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="login-password">{AR.fields.password}</Label>
            <PasswordInput
              id="login-password"
              name="password"
              value={password}
              onChange={setPassword}
              autoComplete="current-password"
              disabled={isPending}
            />
          </div>

          <Button type="submit" className="w-full" disabled={isPending}>
            {isPending ? AR.login.submitting : AR.login.submit}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
