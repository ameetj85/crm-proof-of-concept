"use server";

import { z } from "zod";
import { parseForm, runAction } from "@/lib/action";
import { ActionError, accessibleOnboarding, authorize, resolveOwner, type CurrentUser } from "@/lib/access";
import { audit } from "@/lib/audit";
import { notifyAssigned } from "@/lib/notify";
import { prisma } from "@/lib/prisma";
import { milestoneSchema, ONBOARDING_PHASES } from "@/types/crm";

async function load(user: CurrentUser, id: string) {
  const onboarding = await prisma.onboarding.findFirst({
    where: { AND: [{ id: String(id) }, accessibleOnboarding(user)] },
    include: { deal: { select: { title: true } } },
  });
  if (!onboarding) throw new ActionError("Onboarding not found.");
  return onboarding;
}

export async function moveOnboarding(id: string, phase: string) {
  return runAction(async () => {
    const user = await authorize({ onboarding: ["update"] });
    const next = z.enum(ONBOARDING_PHASES).safeParse(phase);
    if (!next.success) throw new ActionError("Unknown phase.");
    const { deal } = await load(user, id);
    await prisma.$transaction(async (tx) => {
      await tx.onboarding.update({ where: { id }, data: { phase: next.data } });
      await audit(tx, user, "onboarding.phase", id, `${deal.title}: moved to ${next.data}`);
    });
    return { message: `Moved to ${next.data}` };
  });
}

export async function assignOnboarding(id: string, formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ onboarding: ["reassign"] });
    const before = await load(user, id);
    const ownerId = await resolveOwner(user, String(formData.get("ownerId") ?? ""), before.ownerId);
    await prisma.$transaction(async (tx) => {
      await tx.onboarding.update({ where: { id }, data: { ownerId } });
      await audit(tx, user, "onboarding.reassign", id, `Reassigned onboarding of ${before.deal.title}`);
      if (ownerId !== before.ownerId) {
        await notifyAssigned(tx, user, ownerId, "onboarding", { id, label: before.deal.title });
      }
    });
    return { message: "Onboarding reassigned" };
  });
}

export async function addMilestone(onboardingId: string, formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ onboarding: ["update"] });
    const data = parseForm(milestoneSchema, formData);
    await load(user, onboardingId);
    const position = await prisma.milestone.count({ where: { onboardingId } });
    await prisma.milestone.create({ data: { ...data, onboardingId, position } });
    return { message: "Milestone added" };
  });
}

export async function setMilestoneDone(id: string, done: boolean) {
  return runAction(async () => {
    const user = await authorize({ onboarding: ["update"] });
    const { count } = await prisma.milestone.updateMany({
      where: { id: String(id), onboarding: accessibleOnboarding(user) },
      data: { doneAt: done ? new Date() : null },
    });
    if (!count) throw new ActionError("Milestone not found.");
    return {};
  });
}

export async function deleteMilestone(id: string) {
  return runAction(async () => {
    const user = await authorize({ onboarding: ["delete"] });
    await prisma.$transaction(async (tx) => {
      const milestone = await tx.milestone.delete({ where: { id: String(id) } });
      await audit(
        tx,
        user,
        "onboarding.milestone",
        milestone.onboardingId,
        `Deleted milestone ${milestone.title}`,
      );
    });
    return { message: "Milestone deleted" };
  });
}
