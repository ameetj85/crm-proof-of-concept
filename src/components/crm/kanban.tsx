"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { GripVertical } from "lucide-react";
import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { LostFields } from "@/components/crm/deal-stage-field";
import { ActionForm } from "@/components/crm/form";
import { Hint } from "@/components/crm/hint";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/types/crm";

type Stage = { id: string; name: string; lost?: boolean };
type Card = {
  id: string;
  href: string;
  title: string;
  value?: number;
  stageId: string;
  subtitle: string;
  /** Why this card needs attention. */
  warning?: string;
};

export function Kanban({
  stages,
  cards: initialCards,
  action,
}: {
  stages: Stage[];
  cards: Card[];
  action: (id: string, stageId: string, formData?: FormData) => Promise<ActionResult>;
}) {
  const [losing, setLosing] = useState<{ id: string; stageId: string; title: string }>();
  const [, startTransition] = useTransition();
  const [cards, applyMove] = useOptimistic(initialCards, (current, move: { id: string; stageId: string }) =>
    current.map((d) => (d.id === move.id ? { ...d, stageId: move.stageId } : d)),
  );
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor),
  );

  function move(id: string, stageId: string) {
    const card = cards.find((c) => c.id === id);
    if (!card || card.stageId === stageId) return;
    // The card stays where it is until there's a reason.
    if (stages.find((s) => s.id === stageId)?.lost) return setLosing({ id, stageId, title: card.title });
    startTransition(async () => {
      applyMove({ id, stageId });
      const result = await action(id, stageId);
      if (!result.ok) toast.error(result.message);
      else if (result.message) toast.success(result.message);
    });
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    if (over) move(String(active.id), String(over.id));
  }

  return (
    <DndContext id="board" sensors={sensors} onDragEnd={onDragEnd}>
      <div className="flex gap-3 overflow-x-auto pb-4">
        {stages.map((stage) => {
          const inStage = cards.filter((c) => c.stageId === stage.id);
          return (
            <Column key={stage.id} stage={stage} deals={inStage}>
              {inStage.map((deal) => (
                <DealCard key={deal.id} deal={deal} stages={stages} onMove={move} />
              ))}
            </Column>
          );
        })}
      </div>
      <Dialog open={losing !== undefined} onOpenChange={(open) => !open && setLosing(undefined)}>
        {losing && (
          <DialogContent showCloseButton={false} aria-describedby={undefined}>
            <DialogHeader>
              <DialogTitle className="break-words">Mark {losing.title} as lost</DialogTitle>
            </DialogHeader>
            <ActionForm
              action={(formData) => action(losing.id, losing.stageId, formData)}
              submitLabel="Mark as lost"
              submitHint="Close the deal and record the reason for the reports"
              onDone={() => setLosing(undefined)}
            >
              <LostFields />
            </ActionForm>
            <Hint hint="Leave the deal where it was">
              <DialogClose asChild>
                <Button variant="ghost" size="sm" className="justify-self-end">
                  Cancel
                </Button>
              </DialogClose>
            </Hint>
          </DialogContent>
        )}
      </Dialog>
    </DndContext>
  );
}

function Column({ stage, deals, children }: { stage: Stage; deals: Card[]; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  const priced = deals.filter((d) => d.value !== undefined);
  return (
    <section
      ref={setNodeRef}
      aria-label={stage.name}
      className={cn(
        "flex min-h-64 w-64 shrink-0 flex-col gap-2 rounded-xl border bg-gradient-column p-2",
        isOver && "ring-2 ring-ring",
      )}
    >
      <header className="flex items-baseline justify-between px-1 text-sm">
        <h2 className="font-medium">
          {stage.name} <span className="text-muted-foreground">{deals.length}</span>
        </h2>
        <span className="text-muted-foreground">
          {priced.length > 0 && formatMoney(priced.reduce((sum, d) => sum + (d.value ?? 0), 0))}
        </span>
      </header>
      {children}
    </section>
  );
}

function DealCard({
  deal,
  stages,
  onMove,
}: {
  deal: Card;
  stages: Stage[];
  onMove: (id: string, stageId: string) => void;
}) {
  const { setNodeRef, listeners, attributes, transform, isDragging } = useDraggable({ id: deal.id });
  return (
    <article
      ref={setNodeRef}
      aria-label={deal.title}
      style={transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : undefined}
      className={cn(
        // grid-cols-1 caps the content at the card's width; without it, long names stretch the card.
        "grid grid-cols-1 gap-2 rounded-lg border bg-card p-2.5 text-sm shadow-sm",
        isDragging && "relative z-10 shadow-lg",
      )}
    >
      <div className="flex items-start gap-1">
        <Hint hint="Drag to another column. With the keyboard, press Space and use the arrow keys">
          <button
            type="button"
            {...listeners}
            {...attributes}
            aria-label={`Drag ${deal.title}`}
            className="-ml-1 cursor-grab touch-none rounded p-0.5 text-muted-foreground"
          >
            <GripVertical className="size-4" />
          </button>
        </Hint>
        <div className="min-w-0 flex-1">
          <Link href={deal.href} className="font-medium break-words hover:underline">
            {deal.title}
          </Link>
        </div>
        <span className="tabular-nums">{deal.value !== undefined && formatMoney(deal.value)}</span>
      </div>
      <Hint hint={deal.subtitle}>
        <p className="-mt-1.5 truncate pl-5 text-xs text-muted-foreground">{deal.subtitle}</p>
      </Hint>
      {deal.warning && (
        <Badge variant="destructive" className="justify-self-start">
          {deal.warning}
        </Badge>
      )}
      <Hint hint="Move this card to another column without dragging">
        <NativeSelect
          size="sm"
          className="w-full"
          aria-label={`Stage for ${deal.title}`}
          value={deal.stageId}
          onChange={(e) => onMove(deal.id, e.target.value)}
        >
          {stages.map((s) => (
            <NativeSelectOption key={s.id} value={s.id}>
              {s.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Hint>
    </article>
  );
}
