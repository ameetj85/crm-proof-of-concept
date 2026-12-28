"use client";

import type { ErrorProps } from "@/components/crm/error-message";

/** Only for a failure in the root layout itself. No stylesheet or theme is available here. */
export default function GlobalError({ retry }: ErrorProps) {
  return (
    <html lang="en">
      <body
        style={{ colorScheme: "light dark", fontFamily: "system-ui, sans-serif", padding: "3rem 1.5rem" }}
      >
        <title>Something went wrong</title>
        <h1 style={{ fontSize: "1.25rem" }}>Something went wrong</h1>
        <p>The CRM couldn&apos;t be loaded. Try again in a moment. If it keeps happening, tell an admin.</p>
        <button
          onClick={retry}
          style={{ padding: "0.5rem 1rem", border: 0, borderRadius: 8, background: "#7c3aed", color: "#fff" }}
        >
          Try again
        </button>
      </body>
    </html>
  );
}
