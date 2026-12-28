import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { beginOnboarding, deleteDeal, setDealArchived, updateDeal } from "@/actions/deals";
import { ActionButton, ConfirmButton } from "@/components/crm/action-buttons";
import { DealFields } from "@/components/crm/fields";
import { FormDialog } from "@/components/crm/form";
import { LocalTime } from "@/components/crm/local-time";
import { Details, PageHeader, Section } from "@/components/crm/page-parts";
import { Hint } from "@/components/crm/hint";
import { NewTaskButton, TaskList } from "@/components/crm/task-list";
import { Playbook } from "@/components/crm/playbook";
import { Timeline } from "@/components/crm/timeline";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { can, isRep, ownedBy, requireUser } from "@/lib/access";
import { archiveHint, formatDay, formatMoney, fullName } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { companyOptions, contactOptions, ownerOptions, stageOptions } from "@/lib/queries";

export const metadata: Metadata = { title: "Deal" };

export default async function DealPage({ params }: PageProps<"/deals/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const deal = await prisma.deal.findFirst({
    where: { id, ...ownedBy(user) },
    include: {
      stage: true,
      company: true,
      contact: true,
      owner: { select: { name: true } },
      onboarding: true,
    },
  });
  if (!deal) notFound();
  const [canDelete, owners, companies, contacts, stages] = await Promise.all([
    can(user, { deal: ["delete"] }),
    ownerOptions(user),
    companyOptions(user, deal.companyId),
    contactOptions(user, deal.contactId),
    stageOptions(),
  ]);
  // The linked contact may belong to another rep, whose contacts are private.
  const showContact = deal.contact && (!isRep(user) || deal.contact.ownerId === user.id);

  return (
    <>
      <PageHeader
        title={deal.title}
        badge={
          <>
            <Badge variant="outline">{deal.stage.name}</Badge>
            {deal.archivedAt && <Badge variant="secondary">Archived</Badge>}
          </>
        }
      >
        {deal.onboarding && !deal.onboarding.cancelledAt ? (
          <Hint hint="Open this customer's onboarding plan">
            <Button variant="outline" asChild>
              <Link href={`/onboarding/${deal.onboarding.id}`}>Onboarding</Link>
            </Button>
          </Hint>
        ) : (
          deal.stage.type === "won" && (
            <ActionButton
              variant="outline"
              hint="Create an onboarding plan with the standard milestones"
              action={beginOnboarding.bind(null, id)}
            >
              Start onboarding
            </ActionButton>
          )
        )}
        <FormDialog
          title="Edit deal"
          hint="Change this deal's details"
          action={updateDeal.bind(null, id)}
          trigger={<Button variant="outline">Edit</Button>}
        >
          <DealFields
            deal={deal}
            stages={stages}
            companies={companies}
            contacts={contacts}
            owners={owners}
            userId={user.id}
          />
        </FormDialog>
        <ActionButton
          variant="outline"
          hint={archiveHint("deal", deal.archivedAt !== null)}
          action={setDealArchived.bind(null, id, !deal.archivedAt)}
        >
          {deal.archivedAt ? "Restore" : "Archive"}
        </ActionButton>
        {canDelete && (
          <ConfirmButton
            variant="destructive"
            hint="Delete this deal for good"
            title={`Delete ${deal.title}?`}
            description="Its timeline is deleted too, except entries also logged on a contact. This can't be undone."
            confirmLabel="Delete deal"
            action={deleteDeal.bind(null, id)}
          >
            Delete
          </ConfirmButton>
        )}
      </PageHeader>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="grid gap-6">
          <Section title="Details">
            <Details
              items={[
                ["Value", formatMoney(deal.value)],
                [
                  "Weighted value",
                  `${formatMoney((deal.value * deal.stage.probability) / 100)} at ${deal.stage.probability}%`,
                ],
                ["Expected close", formatDay(deal.closeDate)],
                ["Closed", deal.closedAt && <LocalTime value={deal.closedAt} />],
                [
                  "Contact",
                  showContact && deal.contact ? (
                    <Link className="hover:underline" href={`/contacts/${deal.contact.id}`}>
                      {fullName(deal.contact)}
                    </Link>
                  ) : (
                    deal.contact && "Another rep's contact"
                  ),
                ],
                [
                  "Company",
                  deal.company && (
                    <Link className="hover:underline" href={`/companies/${deal.company.id}`}>
                      {deal.company.name}
                    </Link>
                  ),
                ],
                ["Owner", deal.owner.name],
              ]}
            />
          </Section>
          <Playbook user={user} deal={deal} contact={showContact ? deal.contact : null} />
          <Section title="Tasks" action={<NewTaskButton user={user} owners={owners} dealId={id} />}>
            <TaskList user={user} owners={owners} where={{ dealId: id }} />
          </Section>
        </div>
        <Timeline user={user} target={{ dealId: id }} />
      </div>
    </>
  );
}
