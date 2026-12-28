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
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { isRep, requireUser } from "@/lib/access";
import { dealWhere } from "@/lib/filters";
import { formatDay, formatMoney } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { companyOptions, contactOptions, listParams, ownerOptions, stageOptions } from "@/lib/queries";

export const metadata: Metadata = { title: "Deals" };

const BOARD_LIMIT = 500;

export default async function DealsPage({ searchParams }: PageProps<"/deals">) {
  const user = await requireUser();
  const { get, page, skip, take } = await listParams(searchParams);
  const [q, stage, owner, archived] = [get("q"), get("stage"), get("owner"), get("archived")];
  const isList = get("view") === "list";

  // The board always shows every stage of the active deals.
  const boardGet = (key: string) => (key === "stage" || key === "archived" ? "" : get(key));
  const where = dealWhere(user, isList ? get : boardGet);
  const [deals, total, stages, companies, contacts, owners] = await Promise.all([
    prisma.deal.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: isList ? skip : 0,
      take: isList ? take : BOARD_LIMIT,
      include: { stage: true, company: { select: { name: true } }, owner: { select: { name: true } } },
    }),
    prisma.deal.count({ where }),
    stageOptions(),
    companyOptions(user),
    contactOptions(user),
    ownerOptions(user),
  ]);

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
        {isList && <ExportButton entity="deals" params={{ q, stage, owner, archived }} />}
        <FormDialog
          title="New deal"
          hint="Add a deal to the pipeline"
          submitLabel="Create deal"
          action={createDeal}
          trigger={<Button>New deal</Button>}
        >
          <DealFields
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
        hidden={isList ? { view: "list" } : {}}
        filters={[
          ...(isList ? [{ name: "stage", label: "Stage", emptyLabel: "All stages", options: stages }] : []),
          ...(owners ? [{ name: "owner", label: "Owner", emptyLabel: "All owners", options: owners }] : []),
          ...(isList ? [ARCHIVED_FILTER] : []),
        ]}
      />
      {isList ? (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Company</TableHead>
                <TableHead>Stage</TableHead>
                <TableHead>Expected close</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead className="text-right">Value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {deals.map((d) => (
                <TableRow key={d.id}>
                  <TableCell>
                    <Link href={`/deals/${d.id}`} className="font-medium hover:underline">
                      {d.title}
                    </Link>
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
          <Pagination
            path="/deals"
            params={{ view: "list", q, stage, owner, archived }}
            page={page}
            total={total}
          />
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
            stages={stages.map((s) => ({ id: s.value, name: s.label }))}
            action={moveDeal}
            cards={deals.map((d) => ({
              id: d.id,
              href: `/deals/${d.id}`,
              title: d.title,
              value: d.value,
              stageId: d.stageId,
              subtitle: [d.company?.name, isRep(user) ? null : d.owner.name].filter(Boolean).join(" · "),
            }))}
          />
        </>
      )}
    </>
  );
}
