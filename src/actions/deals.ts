"use server";

import { z } from "zod";
import { runAction, parseForm } from "@/lib/action";
import { ActionError, authorize, ownedBy, resolveOwner } from "@/lib/access";
import { audit } from "@/lib/audit";
import { assertPlaybookDone, onStageEntered, startOnboarding } from "@/lib/deal-stage";
import { customFields, inputName, parseCustom, saveCustom, toCustomValues } from "@/lib/custom-fields";
import { assertLinks } from "@/lib/links";
import { notifyAssigned } from "@/lib/notify";
import { prisma } from "@/lib/prisma";
import { dealSchema, lostSchema } from "@/types/crm";

async function getStage(id: string) {
  const stage = await prisma.pipelineStage.findUnique({ where: { id } });
  if (!stage) throw new ActionError("That stage no longer exists.");
  return stage;
}

/** Keeps the original close time when a deal moves between two closed stages. */
const closedAtFor = (stageType: string, current: Date | null = null) =>
  stageType === "open" ? null : (current ?? new Date());

/** Losing a deal needs a reason. Leaving a lost stage clears it. */
function lostFields(
  stageType: string,
  input: z.output<typeof lostSchema>,
  current?: { stage: { type: string }; lostReason: string | null; lostNote: string | null },
) {
  if (stageType !== "lost") return { lostReason: null, lostNote: null };
  // Deals lost before reasons were recorded can still be edited without one.
  if (!input.lostReason && !(current?.stage.type === "lost" && !current.lostReason)) {
    throw new z.ZodError([
      { code: "custom", path: ["lostReason"], message: "Choose why the deal was lost", input: null },
    ]);
  }
  return { lostReason: input.lostReason, lostNote: input.lostNote };
}

/** A deal without a company takes its contact's company. */
async function inheritCompany<T extends { companyId: string | null; contactId: string | null }>(
  data: T,
): Promise<T> {
  if (data.companyId || !data.contactId) return data;
  const contact = await prisma.contact.findUnique({
    where: { id: data.contactId },
    select: { companyId: true },
  });
  return { ...data, companyId: contact?.companyId ?? null };
}

export async function createDeal(formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ deal: ["create"] });
    const { ownerId, ...input } = parseForm(dealSchema, formData);
    const owner = await resolveOwner(user, ownerId);
    const custom = parseCustom(await customFields("deal"), (f) => formData.get(inputName(f)));
    const stage = await getStage(input.stageId);
    await assertLinks(user, input);
    const data = { ...(await inheritCompany(input)), ...lostFields(stage.type, input) };
    const id = await prisma.$transaction(async (tx) => {
      const deal = await tx.deal.create({
        data: { ...data, ownerId: owner, closedAt: closedAtFor(stage.type) },
      });
      await saveCustom(tx, "deal", deal.id, custom);
      await onStageEntered(tx, deal.id, owner, stage);
      await audit(tx, user, "deal.create", deal.id, `Created deal ${deal.title} in ${stage.name}`);
      await notifyAssigned(tx, user, owner, "deal", { id: deal.id, label: deal.title });
      return deal.id;
    });
    return { message: "Deal created", redirectTo: `/deals/${id}` };
  });
}

export async function updateDeal(id: string, formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ deal: ["update"] });
    const { ownerId, ...input } = parseForm(dealSchema, formData);
    const where = { id, ...ownedBy(user) };
    const before = await prisma.deal.findFirst({ where, include: { stage: true, customValues: true } });
    if (!before) throw new ActionError("Deal not found.");
    const custom = parseCustom(
      await customFields("deal"),
      (f) => formData.get(inputName(f)),
      toCustomValues(before.customValues),
    );
    const owner = await resolveOwner(user, ownerId, before.ownerId);
    const stage = await getStage(input.stageId);
    const data = { ...input, ...lostFields(stage.type, input, before) };
    await assertLinks(user, data, before);
    await prisma.$transaction(async (tx) => {
      if (stage.id !== before.stageId) await assertPlaybookDone(tx, id, before.stage, stage);
      await tx.deal.update({
        where,
        data: { ...data, ownerId: owner, closedAt: closedAtFor(stage.type, before.closedAt) },
      });
      await saveCustom(tx, "deal", id, custom);
      await audit(tx, user, "deal.update", id, `Updated deal ${data.title}`);
      if (stage.id !== before.stageId) {
        await onStageEntered(tx, id, owner, stage);
        await audit(tx, user, "deal.stage", id, `${data.title}: ${before.stage.name} → ${stage.name}`);
      }
      if (owner !== before.ownerId) {
        await audit(tx, user, "deal.reassign", id, `Reassigned deal ${data.title}`);
        await notifyAssigned(tx, user, owner, "deal", { id, label: data.title });
      }
    });
    return { message: "Deal saved" };
  });
}

/** `formData` has the reason when the deal is lost. */
export async function moveDeal(id: string, stageId: string, formData?: FormData) {
  return runAction(async () => {
    const user = await authorize({ deal: ["update"] });
    const where = { id, ...ownedBy(user) };
    const before = await prisma.deal.findFirst({ where, include: { stage: true } });
    if (!before) throw new ActionError("Deal not found.");
    const stage = await getStage(stageId);
    if (stage.id === before.stageId) return {};
    const lost = lostFields(stage.type, parseForm(lostSchema, formData ?? new FormData()));
    await prisma.$transaction(async (tx) => {
      await assertPlaybookDone(tx, id, before.stage, stage);
      await tx.deal.update({
        where,
        data: { stageId, closedAt: closedAtFor(stage.type, before.closedAt), ...lost },
      });
      await onStageEntered(tx, id, before.ownerId, stage);
      await audit(tx, user, "deal.stage", id, `${before.title}: ${before.stage.name} → ${stage.name}`);
    });
    return { message: `Moved to ${stage.name}` };
  });
}

export async function setDealArchived(id: string, archived: boolean) {
  return runAction(async () => {
    const user = await authorize({ deal: ["update"] });
    const where = { id, ...ownedBy(user) };
    if (!(await prisma.deal.count({ where }))) throw new ActionError("Deal not found.");
    await prisma.$transaction(async (tx) => {
      const deal = await tx.deal.update({
        where,
        data: { archivedAt: archived ? new Date() : null },
      });
      const verb = archived ? "archive" : "restore";
      await audit(tx, user, `deal.${verb}`, id, `${verb} deal ${deal.title}`);
    });
    return { message: archived ? "Deal archived" : "Deal restored" };
  });
}

export async function deleteDeal(id: string) {
  return runAction(async () => {
    const user = await authorize({ deal: ["delete"] });
    const where = { id, ...ownedBy(user) };
    if (!(await prisma.deal.count({ where }))) throw new ActionError("Deal not found.");
    await prisma.$transaction(async (tx) => {
      const deal = await tx.deal.delete({ where });
      // Drop timeline entries that no longer belong to any record.
      await tx.activity.deleteMany({ where: { contactId: null, dealId: null, leadId: null } });
      await audit(tx, user, "deal.delete", id, `Deleted deal ${deal.title}`);
    });
    return { message: "Deal deleted", redirectTo: "/deals" };
  });
}

/** For deals won before onboarding existed. New wins start it automatically. */
export async function beginOnboarding(id: string) {
  return runAction(async () => {
    const user = await authorize({ deal: ["update"] });
    const deal = await prisma.deal.findFirst({
      where: { id, stage: { type: "won" }, ...ownedBy(user) },
    });
    if (!deal) throw new ActionError("Only won deals can be onboarded.");
    await prisma.$transaction((tx) => startOnboarding(tx, id, deal.ownerId));
    return { message: "Onboarding started" };
  });
}

export async function setPlaybookItemDone(dealId: string, itemId: string, done: boolean) {
  return runAction(async () => {
    const user = await authorize({ deal: ["update"] });
    const deal = await prisma.deal.findFirst({ where: { id: dealId, ...ownedBy(user) } });
    if (!deal) throw new ActionError("Deal not found.");
    const key = { dealId_itemId: { dealId, itemId } };
    if (!done) {
      await prisma.playbookDone.deleteMany({ where: { dealId, itemId } });
      return {};
    }
    const item = await prisma.playbookItem.findFirst({ where: { id: itemId, stageId: deal.stageId } });
    if (!item) throw new ActionError("That step isn't part of this stage.");
    await prisma.playbookDone.upsert({
      where: key,
      update: {},
      create: { dealId, itemId, doneBy: user.name },
    });
    return {};
  });
}
