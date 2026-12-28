import { Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addMilestone, assignOnboarding, deleteMilestone, setMilestoneDone } from "@/actions/onboarding";
import { ConfirmButton, DoneCheckbox } from "@/components/crm/action-buttons";
import { Field, FormDialog, SelectField } from "@/components/crm/form";
import { Details, PageHeader, Section } from "@/components/crm/page-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { accessibleOnboarding, can, isRep, requireUser } from "@/lib/access";
import { formatDay, startOfTodayUtc } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { ownerOptions } from "@/lib/queries";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Onboarding" };

export default async function OnboardingDetailPage({ params }: PageProps<"/onboarding/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const onboarding = await prisma.onboarding.findFirst({
    where: { AND: [{ id }, accessibleOnboarding(user)] },
    include: {
      owner: { select: { name: true } },
      deal: { include: { company: true, owner: { select: { name: true } } } },
      milestones: { orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { position: "asc" }] },
    },
  });
  if (!onboarding) notFound();
  const { deal, milestones } = onboarding;
  const [owners, canDelete] = await Promise.all([ownerOptions(user), can(user, { onboarding: ["delete"] })]);
  // Whoever runs the onboarding may not have access to the deal itself.
  const canOpenDeal = !isRep(user) || deal.ownerId === user.id;
  const today = startOfTodayUtc();

  return (
    <>
      <PageHeader
        title={`Onboarding: ${deal.title}`}
        badge={
          <>
            <Badge variant="outline">{onboarding.phase}</Badge>
            {onboarding.cancelledAt && <Badge variant="secondary">Cancelled: deal reopened</Badge>}
          </>
        }
      >
        {owners && (
          <FormDialog
            title="Hand off onboarding"
            hint="Choose who runs this onboarding"
            action={assignOnboarding.bind(null, id)}
            trigger={<Button variant="outline">Hand off</Button>}
          >
            <SelectField name="ownerId" label="Run by" options={owners} defaultValue={onboarding.ownerId} />
          </FormDialog>
        )}
      </PageHeader>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Section
          title="Milestones"
          action={
            <FormDialog
              title="Add milestone"
              hint="Add another step to this plan"
              submitLabel="Add milestone"
              action={addMilestone.bind(null, id)}
              trigger={
                <Button size="sm" variant="outline">
                  Add milestone
                </Button>
              }
            >
              <Field name="title" label="Title" />
              <Field name="dueDate" label="Due date" type="date" />
            </FormDialog>
          }
        >
          <ul className="grid gap-2 text-sm">
            {milestones.map((m) => {
              const overdue = !m.doneAt && m.dueDate !== null && m.dueDate < today;
              return (
                <li key={m.id} className="flex items-center gap-3">
                  <DoneCheckbox
                    done={m.doneAt !== null}
                    label={m.title}
                    hint={m.doneAt ? "Mark this milestone as not done" : "Mark this milestone as done"}
                    action={setMilestoneDone.bind(null, m.id)}
                  />
                  <span className={cn("mr-auto", m.doneAt && "text-muted-foreground line-through")}>
                    {m.title}
                  </span>
                  {m.dueDate && (
                    <span className={cn("text-xs text-muted-foreground", overdue && "text-destructive")}>
                      {overdue ? "Overdue" : "Due"} {formatDay(m.dueDate)}
                    </span>
                  )}
                  {canDelete && (
                    <ConfirmButton
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Delete ${m.title}`}
                      title="Delete this milestone?"
                      hint="Delete this milestone for good"
                      description="This can't be undone."
                      confirmLabel="Delete"
                      action={deleteMilestone.bind(null, m.id)}
                    >
                      <Trash2 />
                    </ConfirmButton>
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
        <Section title="Details">
          <Details
            items={[
              [
                "Deal",
                canOpenDeal ? (
                  <Link key="deal" className="hover:underline" href={`/deals/${deal.id}`}>
                    {deal.title}
                  </Link>
                ) : (
                  deal.title
                ),
              ],
              ["Company", deal.company?.name],
              ["Sold by", deal.owner.name],
              ["Run by", onboarding.owner.name],
            ]}
          />
        </Section>
      </div>
    </>
  );
}
