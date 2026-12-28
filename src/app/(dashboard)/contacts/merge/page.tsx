import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { mergeContacts } from "@/actions/contacts";
import { ActionForm } from "@/components/crm/form";
import { PageHeader } from "@/components/crm/page-parts";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ownedBy, requireUser } from "@/lib/access";
import { customFields, inputName, toCustomValues } from "@/lib/custom-fields";
import { fullName } from "@/lib/format";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = { title: "Merge contacts" };

export default async function MergePage({ searchParams }: PageProps<"/contacts/merge">) {
  const user = await requireUser();
  const { keep: keepId, drop: dropId } = await searchParams;
  const load = (id: unknown) =>
    typeof id === "string"
      ? prisma.contact.findFirst({
          where: { id, archivedAt: null, ...ownedBy(user) },
          include: { company: true, owner: { select: { name: true } }, customValues: true },
        })
      : null;
  const [keep, drop, fields] = await Promise.all([load(keepId), load(dropId), customFields("contact")]);
  if (!keep || !drop || keep.id === drop.id) notFound();

  const custom = [toCustomValues(keep.customValues), toCustomValues(drop.customValues)];
  const rows: { name: string; label: string; keep?: string | null; drop?: string | null }[] = [
    { name: "firstName", label: "First name", keep: keep.firstName, drop: drop.firstName },
    { name: "lastName", label: "Last name", keep: keep.lastName, drop: drop.lastName },
    { name: "email", label: "Email", keep: keep.email, drop: drop.email },
    { name: "phone", label: "Phone", keep: keep.phone, drop: drop.phone },
    { name: "role", label: "Job title", keep: keep.role, drop: drop.role },
    { name: "companyId", label: "Company", keep: keep.company?.name, drop: drop.company?.name },
    { name: "ownerId", label: "Owner", keep: keep.owner.name, drop: drop.owner.name },
    ...fields.map((f) => ({
      name: inputName(f),
      label: f.label,
      keep: custom[0].get(f.id),
      drop: custom[1].get(f.id),
    })),
  ];

  return (
    <>
      <PageHeader title="Merge contacts" />
      <p className="mb-4 max-w-prose text-sm text-muted-foreground">
        Choose the value to keep for each field. Tags, deals, tasks and the timeline are combined. The second
        contact is archived.
      </p>
      <ActionForm
        action={mergeContacts.bind(null, keep.id, drop.id)}
        submitLabel="Merge contacts"
        submitHint="Combine both into one contact and archive the other"
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Field</TableHead>
              <TableHead>{fullName(keep)} (kept)</TableHead>
              <TableHead>{fullName(drop)} (archived)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.name}>
                <TableCell className="text-muted-foreground">{row.label}</TableCell>
                {(["keep", "drop"] as const).map((side) => (
                  <TableCell key={side}>
                    <label className="flex items-center gap-2">
                      <input
                        type="radio"
                        name={row.name}
                        value={side}
                        aria-label={`${row.label}: ${row[side] || "empty"}`}
                        // Prefer the kept contact, unless only the other one has a value.
                        defaultChecked={(side === "keep") === Boolean(row.keep || !row.drop)}
                      />
                      {row[side] || "—"}
                    </label>
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ActionForm>
    </>
  );
}
