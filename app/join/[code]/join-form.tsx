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
import { signInAndJoin, signUpAndJoin } from "@/lib/actions/auth";
import type { ErrorCode } from "@/lib/errors";
import { loadDocument } from "@/lib/leave";
import { AR } from "@/lib/strings.ar";

type JoinFormProps = {
  code: string;
};

export function JoinForm({ code }: JoinFormProps) {
  const [mode, setMode] = useState<"signup" | "signin">("signup");
  const [fullName, setFullName] = useState("");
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
        const result =
          mode === "signup"
            ? await signUpAndJoin(code, { fullName, email, password })
            : await signInAndJoin(code, { email, password });

        if (!result.ok) {
          setError(result.error);
          return;
        }

        setLeaving(true);
        loadDocument("/courses");
      } catch {
        setError("unexpected");
      }
    });
  }

  function switchMode(nextMode: "signup" | "signin") {
    setMode(nextMode);
    setError(null);
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle className="text-xl">
          {mode === "signup" ? AR.join.signUpHeading : AR.join.signInHeading}
        </CardTitle>
        <CardDescription>
          {mode === "signup"
            ? AR.join.signUpDescription
            : AR.join.signInDescription}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription className="space-y-2">
              <p>{AR.errors[error]}</p>
              {(error === "email_taken" || error === "account_created") &&
                mode === "signup" && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={() => switchMode("signin")}
                  >
                    {AR.join.switchWithExistingEmail}
                  </Button>
                )}
            </AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {mode === "signup" && (
            <div className="space-y-2">
              <Label htmlFor="join-name">{AR.fields.fullName}</Label>
              <Input
                id="join-name"
                name="fullName"
                type="text"
                autoComplete="name"
                placeholder={AR.fields.fullNamePlaceholder}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                disabled={isPending}
              />
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="join-email">{AR.fields.email}</Label>
            <Input
              id="join-email"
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
            <Label htmlFor="join-password">{AR.fields.password}</Label>
            <PasswordInput
              id="join-password"
              name="password"
              value={password}
              onChange={setPassword}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              describedBy={mode === "signup" ? "join-password-hint" : undefined}
              disabled={isPending}
            />
            {mode === "signup" && (
              <p
                id="join-password-hint"
                className="text-xs text-muted-foreground"
              >
                {AR.fields.passwordHint}
              </p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={isPending}>
            {isPending
              ? mode === "signup"
                ? AR.join.signUpSubmitting
                : AR.join.signInSubmitting
              : mode === "signup"
                ? AR.join.signUpSubmit
                : AR.join.signInSubmit}
          </Button>
        </form>

        <Button
          type="button"
          variant="link"
          className="w-full"
          disabled={isPending}
          onClick={() => switchMode(mode === "signup" ? "signin" : "signup")}
        >
          {mode === "signup" ? AR.join.switchToSignIn : AR.join.switchToSignUp}
        </Button>
      </CardContent>
    </Card>
  );
}
