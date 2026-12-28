import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteContact, setContactArchived, updateContact } from "@/actions/contacts";
import { createDeal } from "@/actions/deals";
import { ActionButton, ConfirmButton } from "@/components/crm/action-buttons";
import { ContactFields, DealFields } from "@/components/crm/fields";
import { FormDialog } from "@/components/crm/form";
import { Details, Empty, PageHeader, Section, Tags } from "@/components/crm/page-parts";
import { NewTaskButton, TaskList } from "@/components/crm/task-list";
import { Attachments } from "@/components/crm/attachments";
import { ConsentSection, NoContactBadge } from "@/components/crm/consent";
import { Hint } from "@/components/crm/hint";
import { Timeline } from "@/components/crm/timeline";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { can, ownedBy, requireUser } from "@/lib/access";
import { customFields, toCustomValues } from "@/lib/custom-fields";
import { archiveHint, formatMoney, fullName } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { companyOptions, contactOptions, ownerOptions, stageOptions } from "@/lib/queries";

export const metadata: Metadata = { title: "Contact" };

export default async function ContactPage({ params }: PageProps<"/contacts/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const contact = await prisma.contact.findFirst({
    where: { id, ...ownedBy(user) },
    include: {
      company: true,
      owner: { select: { name: true } },
      tags: true,
      customValues: true,
      deals: {
        where: { archivedAt: null, ...ownedBy(user) },
        orderBy: { updatedAt: "desc" },
        include: { stage: true },
      },
    },
  });
  if (!contact) notFound();
  const [canDelete, fields, owners, companies, contacts, stages, dealFields, canErase] = await Promise.all([
    can(user, { contact: ["delete"] }),
    customFields("contact"),
    ownerOptions(user),
    companyOptions(user, contact.companyId),
    contactOptions(user, id),
    stageOptions(),
    customFields("deal"),
    can(user, { privacy: ["erase"] }),
  ]);
  const custom = toCustomValues(contact.customValues);
  const mergedInto =
    contact.mergedIntoId &&
    (await prisma.contact.findFirst({ where: { id: contact.mergedIntoId, ...ownedBy(user) } }));

  return (
    <>
      <PageHeader
        title={fullName(contact)}
        badge={
          <>
            <NoContactBadge row={contact} />
            {contact.archivedAt && <Badge variant="secondary">Archived</Badge>}
          </>
        }
      >
        <FormDialog
          title="Edit contact"
          hint="Change this contact's details"
          action={updateContact.bind(null, id)}
          trigger={<Button variant="outline">Edit</Button>}
        >
          <ContactFields
            contact={contact}
            fields={fields}
            companies={companies}
            owners={owners}
            userId={user.id}
          />
        </FormDialog>
        <ActionButton
          variant="outline"
          hint={archiveHint("contact", contact.archivedAt !== null)}
          action={setContactArchived.bind(null, id, !contact.archivedAt)}
        >
          {contact.archivedAt ? "Restore" : "Archive"}
        </ActionButton>
        {canErase && (
          <Hint hint="Export or erase everything held about this person">
            <Button variant="outline" asChild>
              <Link href={`/admin/privacy?contact=${id}`}>Privacy</Link>
            </Button>
          </Hint>
        )}
        {canDelete && (
          <ConfirmButton
            variant="destructive"
            hint="Delete this contact for good"
            title={`Delete ${fullName(contact)}?`}
            description="Their files and timeline are deleted too, except entries also logged on a deal. Deals are kept. This can't be undone."
            confirmLabel="Delete contact"
            action={deleteContact.bind(null, id)}
          >
            Delete
          </ConfirmButton>
        )}
      </PageHeader>
      {mergedInto && (
        <p className="mb-4 text-sm text-muted-foreground">
          Merged into{" "}
          <Link className="underline" href={`/contacts/${mergedInto.id}`}>
            {fullName(mergedInto)}
          </Link>
        </p>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="grid gap-6">
          <Section title="Details">
            <Details
              items={[
                [
                  "Company",
                  contact.company && (
                    <Link className="hover:underline" href={`/companies/${contact.company.id}`}>
                      {contact.company.name}
                    </Link>
                  ),
                ],
                ["Job title", contact.role],
                ["Email", contact.email && <a href={`mailto:${contact.email}`}>{contact.email}</a>],
                ["Phone", contact.phone],
                ["Tags", contact.tags.length > 0 && <Tags tags={contact.tags} />],
                ...fields.map((f): [string, React.ReactNode] => [f.label, custom.get(f.id)]),
                ["Owner", contact.owner.name],
              ]}
            />
          </Section>
          <Section
            title="Deals"
            action={
              <FormDialog
                title="New deal"
                hint="Start a deal with this contact"
                submitLabel="Create deal"
                action={createDeal}
                trigger={
                  <Button size="sm" variant="outline">
                    New deal
                  </Button>
                }
              >
                <DealFields
                  fields={dealFields}
                  stages={stages}
                  companies={companies}
                  contacts={contacts}
                  contactId={id}
                  owners={owners}
                  userId={user.id}
                />
              </FormDialog>
            }
          >
            {contact.deals.length === 0 && <Empty>No deals.</Empty>}
            <ul className="grid gap-2 text-sm">
              {contact.deals.map((d) => (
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
          <Section title="Tasks" action={<NewTaskButton user={user} owners={owners} contactId={id} />}>
            <TaskList user={user} owners={owners} where={{ contactId: id }} />
          </Section>
          <Attachments user={user} target={{ contactId: id }} />
          <ConsentSection entity="contact" row={contact} />
        </div>
        <Timeline user={user} target={{ contactId: id }} />
      </div>
    </>
  );
}
