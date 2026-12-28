/** A list's filters and sort as a query string. Sorted, so equal filters always compare equal. */
export const listQuery = (params: Record<string, string>) =>
  new URLSearchParams(
    Object.entries(params)
      .filter(([key, value]) => value && key !== "page")
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  ).toString();

/** Reads one back, in the shape the functions in lib/filters.ts take. */
export function readQuery(query: string) {
  const params = Object.fromEntries(new URLSearchParams(query));
  return { params, get: (key: string) => params[key]?.trim() ?? "" };
}
