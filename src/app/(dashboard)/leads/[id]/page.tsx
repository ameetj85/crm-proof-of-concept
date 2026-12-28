import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { convertLead, deleteLead, setLeadArchived, updateLead } from "@/actions/leads";
import { ActionButton, ConfirmButton } from "@/components/crm/action-buttons";
import { LeadFields } from "@/components/crm/fields";
import { Field, FormDialog, SelectField } from "@/components/crm/form";
import { LocalTime } from "@/components/crm/local-time";
import { Details, Empty, PageHeader, Section } from "@/components/crm/page-parts";
import { Hint } from "@/components/crm/hint";
import { PriorityBadge } from "@/components/crm/priority-badge";
import { ConsentSection, NoContactBadge } from "@/components/crm/consent";
import { Timeline } from "@/components/crm/timeline";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { can, ownedBy, requireUser } from "@/lib/access";
import { matching } from "@/lib/duplicates";
import { customFields, toCustomValues } from "@/lib/custom-fields";
import { archiveHint, fullName } from "@/lib/format";
import { scoreInput } from "@/lib/leads";
import { prisma } from "@/lib/prisma";
import { companyOptions, contactOptions, ownerOptions } from "@/lib/queries";
import { scoreBreakdown } from "@/lib/scoring";

export const metadata: Metadata = { title: "Lead" };

export default async function LeadPage({ params }: PageProps<"/leads/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const lead = await prisma.lead.findFirst({
    where: { id, ...ownedBy(user) },
    include: {
      owner: { select: { name: true } },
      customValues: true,
      events: { orderBy: { createdAt: "desc" }, take: 50 },
    },
  });
  if (!lead) notFound();
  const match = matching(lead);
  const [canDelete, owners, companies, contacts, stages, score, existing, fields, canErase] =
    await Promise.all([
      can(user, { lead: ["delete"] }),
      ownerOptions(user),
      companyOptions(user),
      contactOptions(user),
      prisma.pipelineStage.findMany({ where: { type: "open" }, orderBy: { position: "asc" } }),
      scoreInput(prisma, id),
      match && prisma.contact.findFirst({ where: { AND: [match, ownedBy(user)] } }),
      customFields("lead"),
      can(user, { privacy: ["erase"] }),
    ]);
  const custom = toCustomValues(lead.customValues);
  const sameCompany = companies.find((c) => c.label.toLowerCase() === lead.companyName?.toLowerCase());
  const converted = lead.convertedAt !== null;

  return (
    <>
      <PageHeader
        title={fullName(lead)}
        badge={
          <>
            <Badge variant="outline">{lead.status}</Badge>
            <PriorityBadge score={lead.score} />
            <NoContactBadge row={lead} />
            {lead.archivedAt && <Badge variant="secondary">Archived</Badge>}
          </>
        }
      >
        {converted && lead.dealId && (
          <Hint hint="Go to the deal this lead became">
            <Button asChild>
              <Link href={`/deals/${lead.dealId}`}>Open deal</Link>
            </Button>
          </Hint>
        )}
        {lead.status === "qualified" && (
          <FormDialog
            title="Convert to deal"
            description="Creates the deal and links the contact and company. The timeline moves with them."
            hint="Turn this qualified lead into a deal, with its contact and company"
            submitLabel="Convert"
            submitHint="Create the deal and open it"
            action={convertLead.bind(null, id)}
            trigger={<Button>Convert to deal</Button>}
          >
            <Field
              name="title"
              label="Deal title"
              defaultValue={`${lead.companyName ?? fullName(lead)} deal`}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field name="value" label="Value (USD)" type="number" min={0} step={1} defaultValue={0} />
              <Field name="closeDate" label="Expected close" type="date" />
              <SelectField
                name="stageId"
                label="Stage"
                options={stages.map((s) => ({ value: s.id, label: s.name }))}
                defaultValue={stages[0]?.id}
              />
              <SelectField
                name="contactId"
                label="Contact"
                options={contacts}
                emptyLabel={`Create ${fullName(lead)}`}
                defaultValue={existing?.id}
                hint={existing ? "Matched by email or phone" : undefined}
              />
              <SelectField
                name="companyId"
                label="Company"
                options={companies}
                emptyLabel={lead.companyName ? `Create ${lead.companyName}` : "None"}
                defaultValue={sameCompany?.value}
              />
            </div>
          </FormDialog>
        )}
        {!converted && (
          <FormDialog
            title="Edit lead"
            hint="Change this lead's details"
            action={updateLead.bind(null, id)}
            trigger={<Button variant="outline">Edit</Button>}
          >
            <LeadFields lead={lead} fields={fields} owners={owners} userId={user.id} />
          </FormDialog>
        )}
        <ActionButton
          variant="outline"
          hint={archiveHint("lead", lead.archivedAt !== null)}
          action={setLeadArchived.bind(null, id, !lead.archivedAt)}
        >
          {lead.archivedAt ? "Restore" : "Archive"}
        </ActionButton>
        {canErase && (
          <Hint hint="Export or erase everything held about this person">
            <Button variant="outline" asChild>
              <Link href={`/admin/privacy?lead=${id}`}>Privacy</Link>
            </Button>
          </Hint>
        )}
        {canDelete && (
          <ConfirmButton
            variant="destructive"
            hint="Delete this lead for good"
            title={`Delete ${fullName(lead)}?`}
            description="Anything it was converted into is kept. This can't be undone."
            confirmLabel="Delete lead"
            action={deleteLead.bind(null, id)}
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
                ["Email", lead.email && <a href={`mailto:${lead.email}`}>{lead.email}</a>],
                ["Phone", lead.phone],
                ["Company", lead.companyName],
                ["Job title", lead.jobTitle],
                ["Company size", lead.companySize],
                ["Territory", lead.territory],
                ["Source", lead.source],
                ["Message", lead.message],
                ...fields.map((f): [string, React.ReactNode] => [f.label, custom.get(f.id)]),
                ["Owner", lead.owner.name],
                ["Received", <LocalTime key="t" value={lead.createdAt} />],
              ]}
            />
          </Section>
          <ConsentSection entity="lead" row={lead} />
          <Section title="Score">
            {lead.score === 0 && <Empty>Nothing has earned points yet.</Empty>}
            <Details items={scoreBreakdown(score).map((r) => [r.label, `+${r.points}`])} />
          </Section>
          <Section title="Engagement">
            {lead.events.length === 0 && <Empty>No form submissions or email activity.</Empty>}
            <ul className="grid gap-2 text-sm">
              {lead.events.map((e) => (
                <li key={e.id}>
                  <Badge variant="outline">{e.type.replace("_", " ")}</Badge>{" "}
                  <span className="text-xs text-muted-foreground">
                    <LocalTime value={e.createdAt} />
                  </span>
                  {e.detail && <p className="mt-1 whitespace-pre-wrap">{e.detail}</p>}
                </li>
              ))}
            </ul>
          </Section>
        </div>
        <Timeline user={user} target={{ leadId: id }} />
      </div>
    </>
  );
}
