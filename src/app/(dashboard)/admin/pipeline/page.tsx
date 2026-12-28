import { ArrowDown, ArrowUp } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { createStage, deleteStage, moveStage, updateStage } from "@/actions/admin";
import { ActionButton, ConfirmButton } from "@/components/crm/action-buttons";
import { StageFields } from "@/components/crm/fields";
import { FormDialog } from "@/components/crm/form";
import { PageHeader } from "@/components/crm/page-parts";
import { Hint, HintedLabel } from "@/components/crm/hint";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePagePermission } from "@/lib/access";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = { title: "Pipeline" };

export default async function PipelinePage() {
  await requirePagePermission({ pipeline: ["manage"] });
  const stages = await prisma.pipelineStage.findMany({
    orderBy: { position: "asc" },
    include: { _count: { select: { deals: true, playbook: true } } },
  });
  return (
    <>
      <PageHeader title="Pipeline stages">
        <FormDialog
          title="New stage"
          hint="Add a step to the sales pipeline"
          submitLabel="Create stage"
          action={createStage}
          trigger={<Button>New stage</Button>}
        >
          <StageFields />
        </FormDialog>
      </PageHeader>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Stage</TableHead>
            <TableHead>Type</TableHead>
            <TableHead className="text-right">
              <HintedLabel
                label="Win probability"
                hint="How likely a deal in this stage is to be won. Used for the weighted forecast"
              />
            </TableHead>
            <TableHead className="text-right">Deals</TableHead>
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {stages.map((s, i) => (
            <TableRow key={s.id}>
              <TableCell className="font-medium">{s.name}</TableCell>
              <TableCell>{s.type}</TableCell>
              <TableCell className="text-right tabular-nums">{s.probability}%</TableCell>
              <TableCell className="text-right tabular-nums">{s._count.deals}</TableCell>
              <TableCell>
                <div className="flex justify-end gap-1">
                  <ActionButton
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Move ${s.name} up`}
                    hint="Move this stage earlier in the pipeline"
                    disabled={i === 0}
                    action={moveStage.bind(null, s.id, "up")}
                  >
                    <ArrowUp />
                  </ActionButton>
                  <ActionButton
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Move ${s.name} down`}
                    hint="Move this stage later in the pipeline"
                    disabled={i === stages.length - 1}
                    action={moveStage.bind(null, s.id, "down")}
                  >
                    <ArrowDown />
                  </ActionButton>
                  <Hint hint="Edit the checklist and message templates for this stage">
                    <Button size="sm" variant="ghost" asChild>
                      <Link href={`/admin/pipeline/${s.id}`} aria-label={`Playbook for ${s.name}`}>
                        Playbook ({s._count.playbook})
                      </Link>
                    </Button>
                  </Hint>
                  <FormDialog
                    title="Edit stage"
                    hint="Change this stage's name, type or win probability"
                    action={updateStage.bind(null, s.id)}
                    trigger={
                      <Button size="sm" variant="ghost" aria-label={`Edit ${s.name}`}>
                        Edit
                      </Button>
                    }
                  >
                    <StageFields stage={s} />
                  </FormDialog>
                  <ConfirmButton
                    size="sm"
                    variant="ghost"
                    aria-label={`Delete ${s.name}`}
                    title={`Delete ${s.name}?`}
                    hint="Delete this stage. It must have no deals"
                    description="A stage can only be deleted once it has no deals."
                    confirmLabel="Delete stage"
                    action={deleteStage.bind(null, s.id)}
                  >
                    Delete
                  </ConfirmButton>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
}
