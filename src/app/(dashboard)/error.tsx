"use client";

import { ErrorMessage, type ErrorProps } from "@/components/crm/error-message";

/** Keeps the menu on screen, so people can go somewhere else. */
export default function DashboardError(props: ErrorProps) {
  return <ErrorMessage {...props} />;
}
