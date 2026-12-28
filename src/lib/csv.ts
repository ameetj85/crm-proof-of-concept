import Papa from "papaparse";

/** A cell starting with one of these runs as a formula in Excel and Google Sheets. */
const FORMULA = /^[=+\-@\t\r]/;

const escapeCell = (value: unknown) => {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return typeof value === "string" && FORMULA.test(value) ? `'${value}` : (value ?? "");
};

export function toCsv(columns: string[], rows: unknown[][]) {
  // The byte-order mark makes Excel read the file as UTF-8.
  return `\uFEFF${Papa.unparse({ fields: columns, data: rows.map((r) => r.map(escapeCell)) })}`;
}

const normalize = (header: string) => header.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Rows keyed by normalized header ("First Name" and "first_name" both become "firstname"). */
export function fromCsv(text: string) {
  const { data, errors } = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: normalize,
    // Undo escapeCell, so an exported file can be imported again.
    transform: (value) => (value[0] === "'" && FORMULA.test(value.slice(1)) ? value.slice(1) : value),
  });
  return { rows: data, fatal: errors.find((e) => e.type === "Quotes")?.message };
}

export const cell = (row: Record<string, string>, ...headers: string[]) =>
  headers.map((h) => row[normalize(h)]?.trim()).find(Boolean) ?? "";
