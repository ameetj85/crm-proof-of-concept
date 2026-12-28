import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteCompany, setCompanyArchived, updateCompany } from "@/actions/companies";
import { ActionButton, ConfirmButton } from "@/components/crm/action-buttons";
import { CompanyFields } from "@/components/crm/fields";
import { FormDialog } from "@/components/crm/form";
import { Details, Empty, PageHeader, Section, Tags } from "@/components/crm/page-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { can, isRep, ownedBy, readableCompany, requireUser } from "@/lib/access";
import { customFields, toCustomValues } from "@/lib/custom-fields";
import { archiveHint, formatMoney, fullName } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { ownerOptions } from "@/lib/queries";

import { Attachments } from "@/components/crm/attachments";

export const metadata: Metadata = { title: "Company" };

export default async function CompanyPage({ params }: PageProps<"/companies/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const company = await prisma.company.findFirst({
    where: { AND: [{ id }, readableCompany(user)] },
    include: {
      owner: { select: { name: true } },
      tags: true,
      customValues: true,
      contacts: { where: { archivedAt: null, ...ownedBy(user) }, orderBy: { firstName: "asc" } },
      deals: {
        where: { archivedAt: null, ...ownedBy(user) },
        orderBy: { updatedAt: "desc" },
        include: { stage: true },
      },
    },
  });
  if (!company) notFound();
  // Reps only get the basics of a company someone else owns.
  const full = !isRep(user) || company.ownerId === user.id;
  const [canDelete, fields, owners] = await Promise.all([
    can(user, { company: ["delete"] }),
    customFields("company"),
    ownerOptions(user),
  ]);
  const custom = toCustomValues(company.customValues);

  return (
    <>
      <PageHeader
        title={company.name}
        badge={
          <>
            {company.archivedAt && <Badge variant="secondary">Archived</Badge>}
            {!full && <Badge variant="outline">Read-only</Badge>}
          </>
        }
      >
        {full && (
          <>
            <FormDialog
              title="Edit company"
              hint="Change this company's details"
              action={updateCompany.bind(null, id)}
              trigger={<Button variant="outline">Edit</Button>}
            >
              <CompanyFields company={company} fields={fields} owners={owners} userId={user.id} />
            </FormDialog>
            <ActionButton
              variant="outline"
              hint={archiveHint("company", company.archivedAt !== null)}
              action={setCompanyArchived.bind(null, id, !company.archivedAt)}
            >
              {company.archivedAt ? "Restore" : "Archive"}
            </ActionButton>
            {canDelete && (
              <ConfirmButton
                variant="destructive"
                hint="Delete this company for good"
                title={`Delete ${company.name}?`}
                description="Its contacts and deals are kept but no longer linked to a company. This can't be undone."
                confirmLabel="Delete company"
                action={deleteCompany.bind(null, id)}
              >
                Delete
              </ConfirmButton>
            )}
          </>
        )}
      </PageHeader>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Section title="Details">
          <Details
            items={[
              ["Domain", company.domain],
              ["Industry", company.industry],
              ...(full
                ? ([
                    ["Tags", company.tags.length > 0 && <Tags key="tags" tags={company.tags} />],
                    ...fields.map((f) => [f.label, custom.get(f.id)]),
                    ["Owner", company.owner.name],
                  ] as [string, React.ReactNode][])
                : []),
            ]}
          />
        </Section>
        <div className="grid gap-6">
          <Section title={full && !isRep(user) ? "Contacts" : "My contacts"}>
            {company.contacts.length === 0 && <Empty>No contacts.</Empty>}
            <ul className="grid gap-2 text-sm">
              {company.contacts.map((c) => (
                <li key={c.id}>
                  <Link href={`/contacts/${c.id}`} className="font-medium hover:underline">
                    {fullName(c)}
                  </Link>{" "}
                  <span className="text-muted-foreground">{c.role}</span>
                </li>
              ))}
            </ul>
          </Section>
          {full && <Attachments user={user} target={{ companyId: id }} />}
          <Section title={full && !isRep(user) ? "Deals" : "My deals"}>
            {company.deals.length === 0 && <Empty>No deals.</Empty>}
            <ul className="grid gap-2 text-sm">
              {company.deals.map((d) => (
                <li key={d.id} className="flex items-center gap-2">
                  <Link href={`/deals/${d.id}`} className="font-medium hover:underline">
                    {d.title}
                  </Link>
                  <Badge variant="outline">{d.stage.name}</Badge>
                  <span className="ml-auto tabular-nums">{formatMoney(d.value)}</span>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </div>
    </>
  );
}
