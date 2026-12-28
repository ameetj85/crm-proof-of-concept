import Form from "next/form";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Option } from "@/components/crm/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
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

export type Filter = { name: string; label: string; options: Option[]; emptyLabel: string };

/** A plain GET form, so filters live in the URL. */
export function FilterBar({
  path,
  get,
  filters,
  hidden = {},
}: {
  path: string;
  get: (key: string) => string;
  filters: Filter[];
  hidden?: Record<string, string>;
}) {
  return (
    <Form action={path} className="mb-4 flex flex-wrap items-center gap-2">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Input
        name="q"
        type="search"
        placeholder="Search"
        aria-label="Search"
        defaultValue={get("q")}
        className="w-56"
      />
      {filters.map((f) => (
        <NativeSelect key={f.name} className="max-w-52" name={f.name} aria-label={f.label} defaultValue={get(f.name)}>
          <NativeSelectOption value="">{f.emptyLabel}</NativeSelectOption>
          {f.options.map((o) => (
            <NativeSelectOption key={o.value} value={o.value}>
              {o.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      ))}
      <Button type="submit" variant="outline">
        Apply
      </Button>
    </Form>
  );
}

/** A plain link, not next/link: prefetching would run the export. */
export function ExportButton({ entity, params }: { entity: string; params: Record<string, string> }) {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  return (
    <Button variant="outline" asChild>
      <a href={`/api/export/${entity}?${query}`} download>
        Export CSV
      </a>
    </Button>
  );
}

export const ARCHIVED_FILTER: Filter = {
  name: "archived",
  label: "Status",
  emptyLabel: "Active",
  options: [{ value: "1", label: "Archived" }],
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
    `${path}?${new URLSearchParams({
      ...Object.fromEntries(Object.entries(params).filter(([, v]) => v)),
      page: String(p),
    })}`;
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
      <span>
        {total} {total === 1 ? "result" : "results"}
      </span>
      {pages > 1 && (
        <span className="flex items-center gap-3">
          {page > 1 && <Link href={href(page - 1)}>Previous</Link>}
          Page {page} of {pages}
          {page < pages && <Link href={href(page + 1)}>Next</Link>}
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

export function StatTiles({ tiles }: { tiles: { label: string; value: string }[] }) {
  return (
    <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-xl bg-gradient-brand p-4 text-white shadow-sm">
          <dt className="text-xs">{t.label}</dt>
          <dd className="mt-1 text-2xl font-semibold">{t.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="text-sm text-muted-foreground">{children}</p>
);
