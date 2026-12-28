import { Archive, ArchiveRestore, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { deleteActivity, logActivity, setActivityArchived, updateActivity } from "@/actions/activities";
import { ActionButton, ConfirmButton } from "@/components/crm/action-buttons";
import { DateTimeField, FormDialog, SelectField, TextareaField } from "@/components/crm/form";
import { Hint } from "@/components/crm/hint";
import { LocalTime } from "@/components/crm/local-time";
import { Empty, Section } from "@/components/crm/page-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Activity } from "@/generated/prisma/client";
import { can, isRep, readableActivity, type CurrentUser } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { ACTIVITY_TYPES } from "@/types/crm";

/**
 * Newest first. A contact's timeline also has what was logged on their deals, as far as the user may
 * read it. The caller must already have checked access to the contact, deal or lead.
 */
export async function Timeline({
  user,
  target,
}: {
  user: CurrentUser;
  target: { contactId: string } | { dealId: string } | { leadId: string };
}) {
  const onContact = "contactId" in target;
  const [activities, canDelete] = await Promise.all([
    prisma.activity.findMany({
      where: {
        AND: [onContact ? { OR: [target, { deal: target }] } : target, readableActivity(user)],
      },
      orderBy: { occurredAt: "desc" },
      take: 200,
      include: {
        owner: { select: { name: true } },
        deal: { select: { id: true, title: true, ownerId: true } },
      },
    }),
    can(user, { activity: ["delete"] }),
  ]);
  const active = activities.filter((a) => !a.archivedAt);
  const archived = activities.filter((a) => a.archivedAt);
  const entry = (a: (typeof activities)[number]) => (
    <Entry
      key={a.id}
      activity={a}
      // A rep's own entry can be on a deal that has since moved to someone else.
      deal={onContact && a.deal && (!isRep(user) || a.deal.ownerId === user.id) ? a.deal : null}
      canEdit={!isRep(user) || a.ownerId === user.id}
      canDelete={canDelete}
    />
  );

  return (
    <Section
      title="Timeline"
      action={
        <FormDialog
          title="Log activity"
          hint="Record a call, email, meeting or note"
          submitLabel="Log activity"
          action={logActivity.bind(null, target)}
          trigger={
            <Button size="sm" variant="outline">
              Log activity
            </Button>
          }
        >
          <ActivityFields />
        </FormDialog>
      }
    >
      {active.length === 0 && <Empty>No activity yet.</Empty>}
      <ol className="grid gap-4">{active.map(entry)}</ol>
      {archived.length > 0 && (
        <details className="mt-4 text-sm">
          <Hint hint="Show or hide archived entries">
            <summary className="cursor-pointer text-muted-foreground">Archived ({archived.length})</summary>
          </Hint>
          <ol className="mt-3 grid gap-4">{archived.map(entry)}</ol>
        </details>
      )}
    </Section>
  );
}

function ActivityFields({ activity }: { activity?: Activity }) {
  return (
    <>
      <SelectField
        name="type"
        label="Type"
        options={ACTIVITY_TYPES.map((t) => ({ value: t, label: t }))}
        defaultValue={activity?.type ?? "note"}
      />
      <DateTimeField name="occurredAt" label="When" value={activity?.occurredAt} />
      <TextareaField name="notes" label="Notes" defaultValue={activity?.notes} />
    </>
  );
}

function Entry({
  activity: a,
  deal,
  canEdit,
  canDelete,
}: {
  activity: Activity & { owner: { name: string } };
  deal: { id: string; title: string } | null;
  canEdit: boolean;
  canDelete: boolean;
}) {
  return (
    <li className="text-sm">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="outline">{a.type}</Badge>
        <LocalTime value={a.occurredAt} />
        <span className="mr-auto">
          {a.owner.name}
          {a.externalId && " · from Google"}
          {a.editedAt && " · edited"}
          {deal && (
            <>
              {" · "}
              <Link href={`/deals/${deal.id}`} className="hover:underline">
                {deal.title}
              </Link>
            </>
          )}
        </span>
        {canEdit && !a.archivedAt && (
          <FormDialog
            title="Edit activity"
            hint="Correct this entry"
            action={updateActivity.bind(null, a.id)}
            trigger={
              <Button size="icon-xs" variant="ghost" aria-label={`Edit ${a.type}`}>
                <Pencil />
              </Button>
            }
          >
            <ActivityFields activity={a} />
          </FormDialog>
        )}
        {canEdit && (
          <ActionButton
            size="icon-xs"
            variant="ghost"
            aria-label={`${a.archivedAt ? "Restore" : "Archive"} ${a.type}`}
            hint={
              a.archivedAt
                ? "Put this entry back in the timeline"
                : "Move this entry to the archived list below"
            }
            action={setActivityArchived.bind(null, a.id, !a.archivedAt)}
          >
            {a.archivedAt ? <ArchiveRestore /> : <Archive />}
          </ActionButton>
        )}
        {canDelete && (
          <ConfirmButton
            size="icon-xs"
            variant="ghost"
            aria-label={`Delete ${a.type}`}
            title="Delete this activity?"
            hint="Delete this entry for good"
            description="It will be removed from the timeline for everyone. This can't be undone."
            confirmLabel="Delete"
            action={deleteActivity.bind(null, a.id)}
          >
            <Trash2 />
          </ConfirmButton>
        )}
      </div>
      <p className="mt-1 whitespace-pre-wrap">{a.notes}</p>
    </li>
  );
}
