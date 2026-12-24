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
import { createResetLink } from "@/lib/actions/auth";
import type { ErrorCode } from "@/lib/errors";
import { AR } from "@/lib/strings.ar";

export function ResetLinkCard() {
  const [studentId, setStudentId] = useState("");
  const [resetUrl, setResetUrl] = useState<string | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setResetUrl(null);

    startTransition(async () => {
      const result = await createResetLink(studentId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setResetUrl(result.data.url);
    });
  }

  return (
    <Card className="w-full max-w-lg">
      <CardHeader>
        <CardTitle className="text-lg">{AR.admin.resetCardTitle}</CardTitle>
        <CardDescription>{AR.admin.resetCardDescription}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{AR.errors[error]}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="admin-student-id">{AR.admin.studentIdLabel}</Label>
            <Input
              id="admin-student-id"
              name="studentId"
              type="text"
              dir="ltr"
              placeholder={AR.admin.studentIdPlaceholder}
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              disabled={isPending}
              className="text-left"
            />
          </div>

          <Button type="submit" disabled={isPending}>
            {isPending
              ? AR.admin.generatingResetLink
              : AR.admin.generateResetLink}
          </Button>
        </form>

        {resetUrl && (
          <div className="space-y-2">
            <Label htmlFor="admin-reset-url">{AR.admin.resetLinkLabel}</Label>
            <Input
              id="admin-reset-url"
              type="text"
              dir="ltr"
              readOnly
              value={resetUrl}
              className="text-left"
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
