import { Archive, ArchiveRestore, Trash2 } from "lucide-react";
import { deleteActivity, logActivity, setActivityArchived } from "@/actions/activities";
import { ActionButton, ConfirmButton } from "@/components/crm/action-buttons";
import { FormDialog, NowField, SelectField, TextareaField } from "@/components/crm/form";
import { Hint } from "@/components/crm/hint";
import { LocalTime } from "@/components/crm/local-time";
import { Empty, Section } from "@/components/crm/page-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Activity } from "@/generated/prisma/client";
import { can, isRep, readableActivity, type CurrentUser } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { ACTIVITY_TYPES } from "@/types/crm";

/** Newest first. The caller must already have checked access to the contact, deal or lead. */
export async function Timeline({
  user,
  target,
}: {
  user: CurrentUser;
  target: { contactId: string } | { dealId: string } | { leadId: string };
}) {
  const [activities, canDelete] = await Promise.all([
    prisma.activity.findMany({
      where: { AND: [target, readableActivity(user)] },
      orderBy: { occurredAt: "desc" },
      take: 200,
      include: { owner: { select: { name: true } } },
    }),
    can(user, { activity: ["delete"] }),
  ]);
  const active = activities.filter((a) => !a.archivedAt);
  const archived = activities.filter((a) => a.archivedAt);
  const entry = (a: (typeof activities)[number]) => (
    <Entry key={a.id} activity={a} canEdit={!isRep(user) || a.ownerId === user.id} canDelete={canDelete} />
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
          <SelectField
            name="type"
            label="Type"
            options={ACTIVITY_TYPES.map((t) => ({ value: t, label: t }))}
            defaultValue="note"
          />
          <NowField name="occurredAt" label="When" />
          <TextareaField name="notes" label="Notes" />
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

function Entry({
  activity: a,
  canEdit,
  canDelete,
}: {
  activity: Activity & { owner: { name: string } };
  canEdit: boolean;
  canDelete: boolean;
}) {
  return (
    <li className="text-sm">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="outline">{a.type}</Badge>
        <LocalTime value={a.occurredAt} />
        <span className="mr-auto">{a.owner.name}</span>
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
