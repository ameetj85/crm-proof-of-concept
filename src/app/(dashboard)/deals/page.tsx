import type { Metadata } from "next";
import Link from "next/link";
import { createDeal, moveDeal } from "@/actions/deals";
import { DealFields } from "@/components/crm/fields";
import { FormDialog } from "@/components/crm/form";
import { Kanban } from "@/components/crm/kanban";
import {
  ARCHIVED_FILTER,
  ExportButton,
  FilterBar,
  PageHeader,
  Pagination,
} from "@/components/crm/page-parts";
import { Hint } from "@/components/crm/hint";
import { SavedFilters, SortHead } from "@/components/crm/list-tools";
import { BulkList, SelectPage, SelectRow } from "@/components/crm/bulk";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { isRep, requireUser } from "@/lib/access";
import { customFields } from "@/lib/custom-fields";
import { STALLED_DAYS, stalledReason, stalledWhere } from "@/lib/stalled";
import { dealWhere } from "@/lib/filters";
import { formatDay, formatMoney } from "@/lib/format";
import { listQuery } from "@/lib/list-query";
import { prisma } from "@/lib/prisma";
import {
  companyOptions,
  contactOptions,
  customFilters,
  listParams,
  ownerOptions,
  stageOptions,
} from "@/lib/queries";
import { DEFAULT_SORT, dealOrder } from "@/lib/sort";

export const metadata: Metadata = { title: "Deals" };

const BOARD_LIMIT = 500;

export default async function DealsPage({ searchParams }: PageProps<"/deals">) {
  const user = await requireUser();
  const { get, custom, page, skip, take } = await listParams(searchParams);
  const [q, stage, owner, archived] = [get("q"), get("stage"), get("owner"), get("archived")];
  const isList = get("view") === "list";

  // The board always shows every stage of the active deals.
  const boardGet = (key: string) => (key === "stage" || key === "archived" ? "" : get(key));
  const where = dealWhere(user, isList ? get : boardGet, custom);
  const [deals, total, stages, companies, contacts, owners, fields, fieldFilters, stalled] =
    await Promise.all([
      prisma.deal.findMany({
        where,
        orderBy: dealOrder(isList ? get("sort") : ""),
        skip: isList ? skip : 0,
        take: isList ? take : BOARD_LIMIT,
        include: { stage: true, company: { select: { name: true } }, owner: { select: { name: true } } },
      }),
      prisma.deal.count({ where }),
      stageOptions(),
      companyOptions(user),
      contactOptions(user),
      ownerOptions(user),
      customFields("deal"),
      customFilters("deal"),
      prisma.deal.findMany({ where: { AND: [where, stalledWhere()] }, select: { id: true } }),
    ]);
  const needsPush = new Set(stalled.map((d) => d.id));

  const filters: Record<string, string> = {
    view: isList ? "list" : "",
    q,
    owner,
    stalled: get("stalled"),
    ...custom,
    // The board has no use for these.
    ...(isList ? { stage, archived, sort: get("sort") } : {}),
  };
  const sorting = { path: "/deals", params: filters, fallback: DEFAULT_SORT.deals };

  return (
    <>
      <PageHeader title="Deals">
        <Hint
          hint={
            isList
              ? "Show deals as cards you can drag between stages"
              : "Show deals as a table you can filter and export"
          }
        >
          <Button variant="outline" asChild>
            <Link href={isList ? "/deals" : "/deals?view=list"}>{isList ? "Board view" : "List view"}</Link>
          </Button>
        </Hint>
        {isList && <ExportButton entity="deals" params={filters} />}
        <FormDialog
          title="New deal"
          hint="Add a deal to the pipeline"
          submitLabel="Create deal"
          action={createDeal}
          trigger={<Button>New deal</Button>}
        >
          <DealFields
            fields={fields}
            stages={stages}
            companies={companies}
            contacts={contacts}
            owners={owners}
            userId={user.id}
          />
        </FormDialog>
      </PageHeader>
      <FilterBar
        path="/deals"
        get={get}
        searchHint="Search by deal title"
        hidden={isList ? { view: "list", sort: get("sort") } : {}}
        filters={[
          ...(isList ? [{ name: "stage", label: "Stage", emptyLabel: "All stages", options: stages }] : []),
          ...(owners ? [{ name: "owner", label: "Owner", emptyLabel: "All owners", options: owners }] : []),
          {
            name: "stalled",
            label: "Attention",
            emptyLabel: "All deals",
            options: [{ value: "1", label: "Needs attention" }],
            hint: `Open deals past their close date, or with no activity for ${STALLED_DAYS} days. Then click Apply`,
          },
          ...fieldFilters,
          ...(isList ? [ARCHIVED_FILTER] : []),
        ]}
      />
      <SavedFilters user={user} list="deals" params={filters} />
      {isList ? (
        <>
          <BulkList
            list="deals"
            ids={deals.map((d) => d.id)}
            total={total}
            query={listQuery(filters)}
            owners={owners}
            archived={archived !== ""}
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8">
                    <SelectPage />
                  </TableHead>
                  <SortHead {...sorting} column="title" label="Title" />
                  <SortHead {...sorting} column="company" label="Company" />
                  <SortHead {...sorting} column="stage" label="Stage" />
                  <SortHead {...sorting} column="close" label="Expected close" />
                  <SortHead {...sorting} column="owner" label="Owner" />
                  <SortHead {...sorting} column="value" label="Value" highestFirst className="text-right" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {deals.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell>
                      <SelectRow id={d.id} label={d.title} />
                    </TableCell>
                    <TableCell>
                      <Link href={`/deals/${d.id}`} className="font-medium hover:underline">
                        {d.title}
                      </Link>
                      {needsPush.has(d.id) && (
                        <Badge variant="destructive" className="ml-2">
                          {stalledReason(d)}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>{d.company?.name ?? "—"}</TableCell>
                    <TableCell>{d.stage.name}</TableCell>
                    <TableCell>{formatDay(d.closeDate)}</TableCell>
                    <TableCell>{d.owner.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(d.value)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </BulkList>
          <Pagination path="/deals" params={filters} page={page} total={total} />
        </>
      ) : (
        <>
          {total > BOARD_LIMIT && (
            <p className="mb-3 text-sm text-muted-foreground">
              Showing the {BOARD_LIMIT} most recently updated of {total} deals. Column totals cover only
              these; use the list view for the rest.
            </p>
          )}
          <Kanban
            stages={stages.map((s) => ({ id: s.value, name: s.label, lost: s.type === "lost" }))}
            action={moveDeal}
            cards={deals.map((d) => ({
              id: d.id,
              href: `/deals/${d.id}`,
              title: d.title,
              value: d.value,
              stageId: d.stageId,
              subtitle: [d.company?.name, isRep(user) ? null : d.owner.name].filter(Boolean).join(" · "),
              warning: needsPush.has(d.id) ? stalledReason(d) : undefined,
            }))}
          />
        </>
      )}
    </>
  );
}
