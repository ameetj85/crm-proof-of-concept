"use client";

import { useEffect } from "react";
import { Hint } from "@/components/crm/hint";
import { Button } from "@/components/ui/button";

export type ErrorProps = { error: unknown; retry: () => void };

/** The reference matches the entry in the server's log, which has the details. */
export function errorReference(error: unknown) {
  return error instanceof Error && "digest" in error && error.digest ? String(error.digest) : null;
}

export function ErrorMessage({ error, retry }: ErrorProps) {
  useEffect(() => console.error(error), [error]);
  const reference = errorReference(error);
  return (
    <div role="alert" className="grid max-w-md justify-items-start gap-3">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="text-sm text-muted-foreground">
        This page couldn&apos;t be shown. Try again in a moment. If it keeps happening, tell an admin
        {reference ? " and give them this reference:" : "."}
      </p>
      {reference && <code className="rounded-lg bg-muted px-2 py-1 text-sm">{reference}</code>}
      <Hint hint="Load this page again">
        <Button onClick={retry}>Try again</Button>
      </Hint>
    </div>
  );
}
