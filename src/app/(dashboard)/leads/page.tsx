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
import { HintedLabel } from "@/components/crm/hint";
import { PriorityBadge } from "@/components/crm/priority-badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ownedBy, requireUser } from "@/lib/access";
import { leadWhere } from "@/lib/filters";
import { fullName } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { listParams, ownerOptions } from "@/lib/queries";
import { PRIORITY_HINT } from "@/lib/scoring";
import { LEAD_STATUSES } from "@/types/crm";

export const metadata: Metadata = { title: "Leads" };

export default async function LeadsPage({ searchParams }: PageProps<"/leads">) {
  const user = await requireUser();
  const { get, page, skip, take } = await listParams(searchParams);
  const filters = {
    q: get("q"),
    status: get("status"),
    source: get("source"),
    owner: get("owner"),
    archived: get("archived"),
  };
  const where = leadWhere(user, get);
  const [leads, total, sources, owners] = await Promise.all([
    prisma.lead.findMany({
      where,
      orderBy: [{ score: "desc" }, { createdAt: "desc" }],
      skip,
      take,
      include: { owner: { select: { name: true } } },
    }),
    prisma.lead.count({ where }),
    prisma.lead.groupBy({ by: ["source"], where: ownedBy(user), orderBy: { source: "asc" } }),
    ownerOptions(user),
  ]);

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
          <LeadFields owners={owners} userId={user.id} />
        </FormDialog>
      </PageHeader>
      <FilterBar
        path="/leads"
        get={get}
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
          ARCHIVED_FILTER,
        ]}
      />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>
              <HintedLabel label="Score" hint={PRIORITY_HINT} />
            </TableHead>
            <TableHead>Name</TableHead>
            <TableHead>Company</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Source</TableHead>
            <TableHead>Territory</TableHead>
            <TableHead>Owner</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {leads.map((l) => (
            <TableRow key={l.id}>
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
      <Pagination path="/leads" params={filters} page={page} total={total} />
    </>
  );
}
