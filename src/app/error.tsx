"use client";

import { ErrorMessage, type ErrorProps } from "@/components/crm/error-message";

export default function AppError(props: ErrorProps) {
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <ErrorMessage {...props} />
    </main>
  );
}
