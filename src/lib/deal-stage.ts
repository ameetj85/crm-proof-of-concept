import "server-only";
import type { PipelineStage, Prisma } from "@/generated/prisma/client";
import { ActionError } from "@/lib/access";

type Tx = Prisma.TransactionClient;

/** The milestones every new customer starts with. */
const DEFAULT_MILESTONES = [
  { title: "Handoff call with sales", days: 3 },
  { title: "Client kickoff meeting", days: 7 },
  { title: "Implementation plan agreed", days: 14 },
  { title: "Go live", days: 45 },
  { title: "30-day check-in", days: 75 },
];

/** Required checklist items block moving forward. Losing a deal or moving it back is always allowed. */
export async function assertPlaybookDone(tx: Tx, dealId: string, from: PipelineStage, to: PipelineStage) {
  if (to.type === "lost" || to.position <= from.position) return;
  const missing = await tx.playbookItem.findMany({
    where: { stageId: from.id, required: true, done: { none: { dealId } } },
    orderBy: { position: "asc" },
  });
  if (missing.length) {
    throw new ActionError(
      `Finish the ${from.name} playbook first: ${missing.map((i) => i.title).join(", ")}.`,
    );
  }
}

export async function startOnboarding(tx: Tx, dealId: string, ownerId: string) {
  const today = new Date(new Date().toISOString().slice(0, 10));
  await tx.onboarding.upsert({
    where: { dealId },
    update: { cancelledAt: null },
    create: {
      dealId,
      ownerId,
      milestones: {
        create: DEFAULT_MILESTONES.map(({ title, days }, position) => ({
          title,
          position,
          dueDate: new Date(today.getTime() + days * 86_400_000),
        })),
      },
    },
  });
}

/** Call whenever a deal is created in, or moved to, a stage. */
export async function onStageEntered(tx: Tx, dealId: string, ownerId: string, stage: PipelineStage) {
  await tx.dealStageEvent.create({ data: { dealId, stageId: stage.id } });
  if (stage.type === "won") await startOnboarding(tx, dealId, ownerId);
  else {
    await tx.onboarding.updateMany({
      where: { dealId, cancelledAt: null },
      data: { cancelledAt: new Date() },
    });
  }
}
