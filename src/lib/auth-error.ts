import type { ActionResult } from "@/types/crm";

const MESSAGES: Record<string, string> = {
  VALIDATION_ERROR: "Enter a valid email address.",
  INVALID_TWO_FACTOR_COOKIE: "This took too long. Go back and sign in again.",
  INVALID_CODE: "That code isn't right. Codes change every 30 seconds, so try the current one.",
  INVALID_BACKUP_CODE: "That backup code isn't right, or it was already used.",
  INVALID_PASSWORD: "That password isn't right.",
  INVALID_TOKEN: "This link has expired or was already used. Ask for a new one.",
  PASSWORD_TOO_SHORT: "Use at least 8 characters.",
  PASSWORD_TOO_LONG: "Password is too long.",
};

/** Turns a Better Auth client error into a result that ActionForm can show. */
export function authError(error: { code?: string; message?: string; status?: number }): ActionResult {
  const known = error.code && MESSAGES[error.code];
  const busy = error.status === 429 && !error.code ? "Too many tries. Wait a minute, then try again." : null;
  return { ok: false, message: known || busy || error.message || "Something went wrong. Try again." };
}
