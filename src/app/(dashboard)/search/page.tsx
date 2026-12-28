import type { Metadata } from "next";
import Link from "next/link";
import { Hint } from "@/components/crm/hint";
import { Empty, PageHeader, Section } from "@/components/crm/page-parts";
import { requireUser } from "@/lib/access";
import { listQuery } from "@/lib/list-query";
import { listParams } from "@/lib/queries";
import { cleanQuery, searchAll } from "@/lib/search";

export const metadata: Metadata = { title: "Search" };

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const user = await requireUser();
  const q = cleanQuery((await listParams(searchParams)).get("q"));
  const found = await searchAll(user, q, 8);

  return (
    <>
      <PageHeader title={q ? `Results for "${q}"` : "Search"} />
      {!found.length && (
        <Empty>
          {q
            ? "Nothing found. Archived records and converted leads aren't included; use the Status filter on each list to see those."
            : "Type a name, email or phone number in the box at the top."}
        </Empty>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {found.map(({ title, path, total, rows }) => (
          <Section
            key={title}
            title={title}
            action={
              total > rows.length && (
                <Hint hint="Open the full list with this search">
                  <Link
                    href={`${path}?${listQuery({ q, view: path === "/deals" ? "list" : "" })}`}
                    className="text-sm underline"
                  >
                    See all {total}
                  </Link>
                </Hint>
              )
            }
          >
            <ul className="grid gap-2 text-sm">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link href={`${path}/${r.id}`} className="font-medium hover:underline">
                    {r.name}
                  </Link>
                  <span className="block text-xs text-muted-foreground">
                    {r.detail.filter(Boolean).join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        ))}
      </div>
    </>
  );
}
