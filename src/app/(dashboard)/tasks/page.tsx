import type { Metadata } from "next";
import { FilterBar, PageHeader } from "@/components/crm/page-parts";
import { SavedFilters } from "@/components/crm/list-tools";
import { NewTaskButton, TaskList } from "@/components/crm/task-list";
import { requireUser } from "@/lib/access";
import { taskWhere } from "@/lib/filters";
import { listParams, ownerOptions } from "@/lib/queries";

export const metadata: Metadata = { title: "Tasks" };

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const user = await requireUser();
  const { get } = await listParams(searchParams);
  const params = { q: get("q"), status: get("status"), owner: get("owner"), sort: get("sort") };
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
          {
            name: "sort",
            label: "Order",
            emptyLabel: "Due date first",
            options: [
              { value: "-created", label: "Newest first" },
              { value: "title", label: "Title A to Z" },
            ],
            hint: "Choose the order, then click Apply",
          },
        ]}
      />
      <SavedFilters user={user} list="tasks" params={params} />
      <TaskList
        user={user}
        owners={owners}
        archived={params.status === "archived"}
        where={taskWhere(user, get)}
        list={params}
      />
    </>
  );
}
