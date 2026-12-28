import type { Metadata } from "next";
import Link from "next/link";
import { createLead } from "@/actions/leads";
import { LeadFields } from "@/components/crm/fields";
import { FormDialog } from "@/components/crm/form";
import { ImportButton } from "@/components/crm/import-button";
import {
  ARCHIVED_FILTER,
  ExportButton,
  FilterBar,
  PageHeader,
  Pagination,
} from "@/components/crm/page-parts";
import { PriorityBadge } from "@/components/crm/priority-badge";
import { SavedFilters, SortHead } from "@/components/crm/list-tools";
import { BulkList, SelectPage, SelectRow } from "@/components/crm/bulk";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ownedBy, requireUser } from "@/lib/access";
import { customFields } from "@/lib/custom-fields";
import { leadWhere } from "@/lib/filters";
import { fullName } from "@/lib/format";
import { listQuery } from "@/lib/list-query";
import { prisma } from "@/lib/prisma";
import { customFilters, listParams, ownerOptions } from "@/lib/queries";
import { PRIORITY_HINT } from "@/lib/scoring";
import { LEAD_STATUSES } from "@/types/crm";
import { DEFAULT_SORT, leadOrder } from "@/lib/sort";

export const metadata: Metadata = { title: "Leads" };

export default async function LeadsPage({ searchParams }: PageProps<"/leads">) {
  const user = await requireUser();
  const { get, custom, page, skip, take } = await listParams(searchParams);
  const filters = {
    q: get("q"),
    status: get("status"),
    source: get("source"),
    owner: get("owner"),
    archived: get("archived"),
    sort: get("sort"),
    ...custom,
  };
  const where = leadWhere(user, get, custom);
  const [leads, total, sources, owners, fields, fieldFilters] = await Promise.all([
    prisma.lead.findMany({
      where,
      orderBy: leadOrder(get("sort")),
      skip,
      take,
      include: { owner: { select: { name: true } } },
    }),
    prisma.lead.count({ where }),
    prisma.lead.groupBy({ by: ["source"], where: ownedBy(user), orderBy: { source: "asc" } }),
    ownerOptions(user),
    customFields("lead"),
    customFilters("lead"),
  ]);

  const sorting = { path: "/leads", params: filters, fallback: DEFAULT_SORT.leads };

  return (
    <>
      <PageHeader title="Leads">
        <ImportButton entity="leads" />
        <ExportButton entity="leads" params={filters} />
        <FormDialog
          title="New lead"
          hint="Add an enquiry by hand"
          submitLabel="Create lead"
          action={createLead}
          trigger={<Button>New lead</Button>}
        >
          <LeadFields fields={fields} owners={owners} userId={user.id} />
        </FormDialog>
      </PageHeader>
      <FilterBar
        path="/leads"
        get={get}
        hidden={{ sort: get("sort") }}
        searchHint="Search by name, email or company"
        filters={[
          {
            name: "status",
            label: "Lead status",
            emptyLabel: "Not converted",
            options: [...LEAD_STATUSES, "converted"].map((s) => ({ value: s, label: s })),
          },
          {
            name: "source",
            label: "Source",
            emptyLabel: "All sources",
            options: sources.map((s) => ({ value: s.source, label: s.source })),
          },
          ...(owners ? [{ name: "owner", label: "Owner", emptyLabel: "All owners", options: owners }] : []),
          ...fieldFilters,
          ARCHIVED_FILTER,
        ]}
      />
      <SavedFilters user={user} list="leads" params={filters} />
      <BulkList
        list="leads"
        ids={leads.map((l) => l.id)}
        total={total}
        query={listQuery(filters)}
        owners={owners}
        archived={filters.archived !== ""}
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8">
                <SelectPage />
              </TableHead>
              <SortHead {...sorting} column="score" label="Score" hint={PRIORITY_HINT} highestFirst />
              <SortHead {...sorting} column="name" label="Name" />
              <SortHead {...sorting} column="company" label="Company" />
              <SortHead {...sorting} column="status" label="Status" />
              <SortHead {...sorting} column="source" label="Source" />
              <SortHead {...sorting} column="territory" label="Territory" />
              <SortHead {...sorting} column="owner" label="Owner" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {leads.map((l) => (
              <TableRow key={l.id}>
                <TableCell>
                  <SelectRow id={l.id} label={fullName(l)} />
                </TableCell>
                <TableCell>
                  <PriorityBadge score={l.score} />
                </TableCell>
                <TableCell>
                  <Link href={`/leads/${l.id}`} className="font-medium hover:underline">
                    {fullName(l)}
                  </Link>
                </TableCell>
                <TableCell>{l.companyName ?? "—"}</TableCell>
                <TableCell>{l.status}</TableCell>
                <TableCell>{l.source}</TableCell>
                <TableCell>{l.territory ?? "—"}</TableCell>
                <TableCell>{l.owner.name}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </BulkList>
      <Pagination path="/leads" params={filters} page={page} total={total} />
    </>
  );
}
