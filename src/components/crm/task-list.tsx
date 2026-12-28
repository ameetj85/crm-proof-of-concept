import { Archive, ArchiveRestore, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { createTask, deleteTask, setTaskArchived, setTaskDone, updateTask } from "@/actions/tasks";
import { ActionButton, ConfirmButton, DoneCheckbox } from "@/components/crm/action-buttons";
import { BulkList, SelectPage, SelectRow } from "@/components/crm/bulk";
import { TaskFields } from "@/components/crm/fields";
import { FormDialog, type Option } from "@/components/crm/form";
import { Empty } from "@/components/crm/page-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Prisma } from "@/generated/prisma/client";
import { can, isRep, ownedBy, type CurrentUser } from "@/lib/access";
import { archiveHint, formatDay, fullName, startOfTodayUtc } from "@/lib/format";
import { listQuery } from "@/lib/list-query";
import { prisma } from "@/lib/prisma";
import { taskOrder } from "@/lib/sort";
import { cn } from "@/lib/utils";

export function NewTaskButton({
  user,
  owners,
  ...link
}: {
  user: CurrentUser;
  owners: Option[] | null;
  contactId?: string;
  dealId?: string;
}) {
  return (
    <FormDialog
      title="New task"
      hint="Add a follow-up or to-do with a due date"
      submitLabel="Create task"
      action={createTask}
      trigger={
        <Button size="sm" variant="outline">
          New task
        </Button>
      }
    >
      <TaskFields owners={owners} userId={user.id} {...link} />
    </FormDialog>
  );
}

export async function TaskList({
  user,
  owners,
  where,
  archived = false,
  take = 200,
  list,
}: {
  user: CurrentUser;
  owners: Option[] | null;
  where: Prisma.TaskWhereInput;
  archived?: boolean;
  take?: number;
  /** The Tasks page's filters. Turns on sorting and bulk actions. */
  list?: Record<string, string>;
}) {
  const scoped = { AND: [where, { archivedAt: archived ? { not: null } : null }, ownedBy(user)] };
  const [tasks, total] = await Promise.all([
    prisma.task.findMany({
      where: scoped,
      orderBy: taskOrder(list?.sort ?? ""),
      take,
      include: { contact: true, deal: true, owner: { select: { name: true } } },
    }),
    list ? prisma.task.count({ where: scoped }) : 0,
  ]);
  if (!tasks.length) return <Empty>No tasks.</Empty>;

  const canDelete = await can(user, { task: ["delete"] });
  const today = startOfTodayUtc();
  // A task can be linked to a record that has since moved to another rep.
  const visible = (row: { ownerId: string } | null) =>
    row !== null && (!isRep(user) || row.ownerId === user.id);

  const items = (
    <ul className="grid gap-1">
      {tasks.map((task) => {
        const done = task.completedAt !== null;
        const overdue = !done && task.dueDate !== null && task.dueDate < today;
        return (
          <li key={task.id} className="flex items-center gap-3 rounded-lg px-1 py-1.5 text-sm">
            <DoneCheckbox
              done={done}
              label={`Complete ${task.title}`}
              hint={done ? "Mark this task as not done" : "Mark this task as done"}
              action={setTaskDone.bind(null, task.id)}
            />
            <div className="min-w-0 flex-1">
              <span className={cn(done && "text-muted-foreground line-through")}>{task.title}</span>
              <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                {task.dueDate && (
                  <span className={cn(overdue && "text-destructive")}>
                    {overdue ? "Overdue" : "Due"} {formatDay(task.dueDate)}
                  </span>
                )}
                {task.contact && visible(task.contact) && (
                  <Link href={`/contacts/${task.contact.id}`} className="hover:underline">
                    {fullName(task.contact)}
                  </Link>
                )}
                {task.deal && visible(task.deal) && (
                  <Link href={`/deals/${task.deal.id}`} className="hover:underline">
                    {task.deal.title}
                  </Link>
                )}
                {!isRep(user) && <span>{task.owner.name}</span>}
              </div>
            </div>
            <Badge variant={task.priority === "high" ? "default" : "outline"}>{task.priority}</Badge>
            <FormDialog
              title="Edit task"
              hint="Edit this task"
              action={updateTask.bind(null, task.id)}
              trigger={
                <Button size="icon-sm" variant="ghost" aria-label={`Edit ${task.title}`}>
                  <Pencil />
                </Button>
              }
            >
              <TaskFields task={task} owners={owners} userId={user.id} />
            </FormDialog>
            <ActionButton
              size="icon-sm"
              variant="ghost"
              aria-label={`${archived ? "Restore" : "Archive"} ${task.title}`}
              hint={archiveHint("task", archived)}
              action={setTaskArchived.bind(null, task.id, !archived)}
            >
              {archived ? <ArchiveRestore /> : <Archive />}
            </ActionButton>
            {canDelete && (
              <ConfirmButton
                size="icon-sm"
                variant="ghost"
                aria-label={`Delete ${task.title}`}
                title="Delete this task?"
                hint="Delete this task for good"
                description="This can't be undone."
                confirmLabel="Delete"
                action={deleteTask.bind(null, task.id)}
              >
                <Trash2 />
              </ConfirmButton>
            )}
            {list && <SelectRow id={task.id} label={task.title} />}
          </li>
        );
      })}
    </ul>
  );
  if (!list) return items;
  return (
    <BulkList
      list="tasks"
      ids={tasks.map((t) => t.id)}
      total={total}
      query={listQuery(list)}
      owners={owners}
      archived={archived}
    >
      <div className="mb-1 flex items-center justify-between gap-3 px-1 text-sm text-muted-foreground">
        <span>{total > tasks.length ? `Showing ${tasks.length} of ${total} tasks` : ""}</span>
        <span className="flex items-center gap-2">
          Select all
          <SelectPage />
        </span>
      </div>
      {items}
    </BulkList>
  );
}
