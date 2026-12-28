import type { Metadata } from "next";
import { LocalTime } from "@/components/crm/local-time";
import { FilterBar, PageHeader, Pagination } from "@/components/crm/page-parts";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePagePermission } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { listParams } from "@/lib/queries";

export const metadata: Metadata = { title: "Audit log" };

const ENTITIES = [
  "company",
  "contact",
  "deal",
  "activity",
  "task",
  "stage",
  "user",
  "lead",
  "invitation",
  "onboarding",
  "import",
  "export",
  "field",
  "playbook",
  "routing",
  "apikey",
  "backup",
  "target",
  "product",
  "quote",
  "attachment",
  "privacy",
  "google",
];

export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  await requirePagePermission({ audit: ["read"] });
  const { get, page, skip, take } = await listParams(searchParams);
  const [q, type] = [get("q"), get("type")];
  const where = {
    ...(q ? { OR: [{ summary: { contains: q } }, { actorName: { contains: q } }] } : {}),
    ...(type ? { entityType: type } : {}),
  };
  const [entries, total] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
    prisma.auditLog.count({ where }),
  ]);
  return (
    <>
      <PageHeader title="Audit log" />
      <FilterBar
        path="/admin/audit"
        get={get}
        searchHint="Search by person or by what changed"
        filters={[
          {
            name: "type",
            label: "Record type",
            emptyLabel: "All types",
            options: ENTITIES.map((e) => ({ value: e, label: e })),
          },
        ]}
      />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>When</TableHead>
            <TableHead>Who</TableHead>
            <TableHead>Action</TableHead>
            <TableHead>Details</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.map((e) => (
            <TableRow key={e.id}>
              <TableCell>
                <LocalTime value={e.createdAt} />
              </TableCell>
              <TableCell>{e.actorName}</TableCell>
              <TableCell>{e.action}</TableCell>
              <TableCell className="whitespace-normal">{e.summary}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Pagination path="/admin/audit" params={{ q, type }} page={page} total={total} />
    </>
  );
}
