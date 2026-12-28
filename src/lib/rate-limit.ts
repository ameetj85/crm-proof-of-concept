import "server-only";

const WINDOW_MS = 10 * 60_000;
const LIMIT = 20;
const hits = new Map<string, number[]>();

/** Sliding window kept in memory: enough for one server, and it resets on restart. */
export function allowRequest(key: string) {
  const now = Date.now();
  if (hits.size > 10_000) hits.clear();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= LIMIT) return false;
  hits.set(key, [...recent, now]);
  return true;
}
