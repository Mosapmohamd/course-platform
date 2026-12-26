"use client";

import { useState } from "react";

/**
 * A refresh that fails to load a section must not take away what the person is
 * working in. The last content that loaded stays on screen, under the error.
 */
export function KeepLastGood({
  failed,
  error,
  children,
}: {
  failed: boolean;
  error: React.ReactNode;
  children: React.ReactNode;
}) {
  const [good, setGood] = useState<React.ReactNode>(failed ? null : children);
  if (!failed && good !== children) setGood(children);
  return (
    <>
      {failed && error}
      {failed ? good : children}
    </>
  );
}
