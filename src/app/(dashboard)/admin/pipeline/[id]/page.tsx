import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { deletePlaybookItem, savePlaybookItem } from "@/actions/settings";
import { ConfirmButton } from "@/components/crm/action-buttons";
import { PlaybookFields } from "@/components/crm/fields";
import { FormDialog } from "@/components/crm/form";
import { Empty, PageHeader } from "@/components/crm/page-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requirePagePermission } from "@/lib/access";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = { title: "Playbook" };

export default async function PlaybookPage({ params }: PageProps<"/admin/pipeline/[id]">) {
  await requirePagePermission({ pipeline: ["manage"] });
  const { id } = await params;
  const stage = await prisma.pipelineStage.findUnique({
    where: { id },
    include: { playbook: { orderBy: { position: "asc" } } },
  });
  if (!stage) notFound();
  return (
    <>
      <PageHeader title={`${stage.name} playbook`}>
        <FormDialog
          title="Add step"
          hint="Add a checklist item or message template"
          submitLabel="Add step"
          action={savePlaybookItem.bind(null, id, null)}
          trigger={<Button>Add step</Button>}
        >
          <PlaybookFields />
        </FormDialog>
      </PageHeader>
      <p className="mb-4 max-w-prose text-sm text-muted-foreground">
        Shown on every deal in this stage. A deal can&apos;t move forward until its required steps are ticked,
        but it can always be moved back or marked lost.
      </p>
      {stage.playbook.length === 0 && <Empty>No steps yet.</Empty>}
      <ul className="grid gap-2">
        {stage.playbook.map((item) => (
          <li key={item.id} className="flex items-center gap-3 rounded-xl border bg-card p-3 text-sm">
            <Badge variant="outline">{item.kind}</Badge>
            <span className="mr-auto font-medium">
              {item.title} {item.required && <Badge variant="secondary">Required</Badge>}
            </span>
            <FormDialog
              title="Edit step"
              hint="Change this step"
              action={savePlaybookItem.bind(null, id, item.id)}
              trigger={
                <Button size="sm" variant="ghost" aria-label={`Edit ${item.title}`}>
                  Edit
                </Button>
              }
            >
              <PlaybookFields item={item} />
            </FormDialog>
            <ConfirmButton
              size="sm"
              variant="ghost"
              aria-label={`Delete ${item.title}`}
              title={`Delete ${item.title}?`}
              hint="Delete this step from every deal"
              description="It disappears from every deal, including who completed it."
              confirmLabel="Delete step"
              action={deletePlaybookItem.bind(null, item.id)}
            >
              Delete
            </ConfirmButton>
          </li>
        ))}
      </ul>
    </>
  );
}
