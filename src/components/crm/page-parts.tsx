import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import type { Option } from "@/components/crm/form";
import { Hint, HintedLabel } from "@/components/crm/hint";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { listQuery } from "@/lib/list-query";
import { PAGE_SIZE } from "@/lib/queries";

export function PageHeader({
  title,
  badge,
  children,
}: {
  title: string;
  badge?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <h1 className="text-xl font-semibold">{title}</h1>
        {badge}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </header>
  );
}

export type Filter = { name: string; label: string; options: Option[]; emptyLabel: string; hint?: string };

/** A plain GET form, so filters live in the URL. */
export function FilterBar({
  path,
  get,
  searchHint,
  filters,
  hidden = {},
}: {
  path: string;
  get: (key: string) => string;
  searchHint: string;
  filters: Filter[];
  /** Kept as they are when the form is submitted, such as the sort order. */
  hidden?: Record<string, string>;
}) {
  return (
    <Form action={path} className="mb-4 flex flex-wrap items-center gap-2">
      {Object.entries(hidden).map(
        ([name, value]) => value && <input key={name} type="hidden" name={name} value={value} />,
      )}
      <Hint hint={searchHint}>
        <Input
          name="q"
          type="search"
          placeholder="Search"
          aria-label="Search"
          defaultValue={get("q")}
          className="w-56"
        />
      </Hint>
      {filters.map((f) => (
        <Hint key={f.name} hint={f.hint ?? `Filter by ${f.label.toLowerCase()}, then click Apply`}>
          <NativeSelect className="max-w-52" name={f.name} aria-label={f.label} defaultValue={get(f.name)}>
            <NativeSelectOption value="">{f.emptyLabel}</NativeSelectOption>
            {f.options.map((o) => (
              <NativeSelectOption key={o.value} value={o.value}>
                {o.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Hint>
      ))}
      <Hint hint="Update the list with this search and these filters">
        <Button type="submit" variant="outline">
          Apply
        </Button>
      </Hint>
    </Form>
  );
}

/** A plain link, not next/link: prefetching would run the export. */
export function ExportButton({ entity, params }: { entity: string; params: Record<string, string> }) {
  return (
    <Hint hint={`Download the ${entity} that match the current filters as a spreadsheet file`}>
      <Button variant="outline" asChild>
        <a href={`/api/export/${entity}?${listQuery(params)}`} download>
          Export CSV
        </a>
      </Button>
    </Hint>
  );
}

export const ARCHIVED_FILTER: Filter = {
  name: "archived",
  label: "Status",
  emptyLabel: "Active",
  options: [{ value: "1", label: "Archived" }],
  hint: "Choose active or archived records, then click Apply",
};

export function Pagination({
  path,
  params,
  page,
  total,
}: {
  path: string;
  params: Record<string, string>;
  page: number;
  total: number;
}) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (p: number) =>
    `${path}?${new URLSearchParams([...new URLSearchParams(listQuery(params)), ["page", String(p)]])}`;
  // Archiving everything on the last page leaves the URL pointing past the end.
  if (page > pages) redirect(href(pages));
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
      <span>
        {total} {total === 1 ? "result" : "results"}
      </span>
      {pages > 1 && (
        <span className="flex items-center gap-3">
          {page > 1 && (
            <Hint hint={`Go to page ${page - 1}`}>
              <Link href={href(page - 1)}>Previous</Link>
            </Hint>
          )}
          Page {page} of {pages}
          {page < pages && (
            <Hint hint={`Go to page ${page + 1}`}>
              <Link href={href(page + 1)}>Next</Link>
            </Hint>
          )}
        </span>
      )}
    </div>
  );
}

export function Tags({ tags }: { tags: { id: string; name: string }[] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {tags.map((t) => (
        <Badge key={t.id} variant="secondary">
          {t.name}
        </Badge>
      ))}
    </span>
  );
}

export function Details({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
      {items.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 break-words">{value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function StatTiles({ tiles }: { tiles: { label: string; value: string; hint: string }[] }) {
  return (
    <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-xl bg-gradient-brand p-4 text-white shadow-sm">
          <dt className="text-xs">
            <HintedLabel label={t.label} hint={t.hint} />
          </dt>
          <dd className="mt-1 text-2xl font-semibold">{t.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="text-sm text-muted-foreground">{children}</p>
);
