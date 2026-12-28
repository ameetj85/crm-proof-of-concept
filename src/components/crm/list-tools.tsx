import { ArrowDown, ArrowUp, X } from "lucide-react";
import Link from "next/link";
import { removeFilter, saveFilter } from "@/actions/personal";
import { ActionButton } from "@/components/crm/action-buttons";
import { Field, FormDialog } from "@/components/crm/form";
import { Hint } from "@/components/crm/hint";
import { Button } from "@/components/ui/button";
import { TableHead } from "@/components/ui/table";
import type { CurrentUser } from "@/lib/access";
import { listQuery } from "@/lib/list-query";
import { prisma } from "@/lib/prisma";
import { cn } from "@/lib/utils";
import type { ListName } from "@/types/crm";

/** A column heading that sorts the list. `column` is a key from lib/sort.ts. */
export function SortHead({
  path,
  params,
  fallback,
  column,
  label,
  hint,
  highestFirst = false,
  className,
}: {
  path: string;
  params: Record<string, string>;
  /** The list's order when none is chosen. */
  fallback: string;
  column: string;
  label: string;
  hint?: string;
  highestFirst?: boolean;
  className?: string;
}) {
  const current = params.sort || fallback;
  const [up, down] = [current === column, current === `-${column}`];
  const next = up || (!down && highestFirst) ? `-${column}` : column;
  const Arrow = up ? ArrowUp : ArrowDown;
  return (
    <TableHead className={className} aria-sort={up ? "ascending" : down ? "descending" : undefined}>
      <Hint
        hint={`${hint ? `${hint}. ` : ""}Click to ${up || down ? "reverse the order" : `sort by ${label.toLowerCase()}`}`}
      >
        <Link
          href={`${path}?${listQuery({ ...params, sort: next })}`}
          prefetch={false}
          scroll={false}
          className="inline-flex items-center gap-1 hover:underline"
        >
          {label}
          <Arrow className={cn("size-3.5", !up && !down && "invisible")} aria-hidden />
        </Link>
      </Hint>
    </TableHead>
  );
}

/** The user's own named filter sets, and a button to add the current one. */
export async function SavedFilters({
  user,
  list,
  params,
}: {
  user: CurrentUser;
  list: ListName;
  params: Record<string, string>;
}) {
  const saved = await prisma.savedFilter.findMany({
    where: { userId: user.id, list },
    orderBy: { name: "asc" },
  });
  const current = listQuery(params);
  // The list view of deals is a choice of layout, not a filter.
  const filtering = Object.entries(params).some(([key, value]) => value && key !== "view");
  const isSaved = saved.some((f) => f.query === current);
  if (!saved.length && !filtering) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      {saved.length > 0 && (
        <ul aria-label="Saved filters" className="flex flex-wrap gap-2">
          {saved.map((f) => (
            <li
              key={f.id}
              className={cn(
                "flex items-center rounded-full border pr-0.5 pl-3 text-sm",
                f.query === current && "border-primary bg-primary/10 font-medium",
              )}
            >
              <Hint hint="Show the list with this saved filter">
                <Link
                  href={`/${list}?${f.query}`}
                  aria-current={f.query === current ? "true" : undefined}
                  className="hover:underline"
                >
                  {f.name}
                </Link>
              </Hint>
              <ActionButton
                size="icon-xs"
                variant="ghost"
                className="ml-1 rounded-full"
                aria-label={`Remove saved filter ${f.name}`}
                hint="Remove this saved filter. The records stay as they are"
                action={removeFilter.bind(null, f.id)}
              >
                <X />
              </ActionButton>
            </li>
          ))}
        </ul>
      )}
      {filtering && !isSaved && (
        <FormDialog
          title="Save filter"
          hint="Keep this search, these filters and this order, to use again in one click"
          description="Only you will see it. Using a name you already have replaces that one."
          action={saveFilter.bind(null, list, current)}
          trigger={
            <Button size="sm" variant="ghost">
              Save filter
            </Button>
          }
        >
          <Field name="name" label="Name" placeholder="West coast VIPs" />
        </FormDialog>
      )}
      {filtering && (
        <Hint hint="Remove the search, filters and order">
          <Button size="sm" variant="ghost" asChild>
            <Link href={params.view ? `/${list}?view=${params.view}` : `/${list}`}>Reset</Link>
          </Button>
        </Hint>
      )}
    </div>
  );
}
