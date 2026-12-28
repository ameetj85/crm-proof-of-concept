import type { Metadata } from "next";
import { FilterBar, PageHeader } from "@/components/crm/page-parts";
import { NewTaskButton, TaskList } from "@/components/crm/task-list";
import { requireUser } from "@/lib/access";
import { listParams, ownerOptions } from "@/lib/queries";

export const metadata: Metadata = { title: "Tasks" };

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const user = await requireUser();
  const { get } = await listParams(searchParams);
  const status = get("status");
  const owners = await ownerOptions(user);
  return (
    <>
      <PageHeader title="Tasks">
        <NewTaskButton user={user} owners={owners} />
      </PageHeader>
      <FilterBar
        path="/tasks"
        get={get}
        searchHint="Search by task title"
        filters={[
          {
            name: "status",
            label: "Status",
            emptyLabel: "Open",
            options: [
              { value: "done", label: "Completed" },
              { value: "archived", label: "Archived" },
            ],
          },
          ...(owners ? [{ name: "owner", label: "Assignee", emptyLabel: "Everyone", options: owners }] : []),
        ]}
      />
      <TaskList
        user={user}
        owners={owners}
        archived={status === "archived"}
        where={{
          title: { contains: get("q") },
          ...(status === "archived" ? {} : { completedAt: status === "done" ? { not: null } : null }),
          ...(get("owner") ? { ownerId: get("owner") } : {}),
        }}
      />
    </>
  );
}
