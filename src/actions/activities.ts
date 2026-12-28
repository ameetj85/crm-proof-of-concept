"use server";

import { parseForm, runAction } from "@/lib/action";
import { ActionError, authorize, ownedBy } from "@/lib/access";
import { audit } from "@/lib/audit";
import { refreshScore } from "@/lib/leads";
import { assertLinks } from "@/lib/links";
import { prisma } from "@/lib/prisma";
import { activitySchema } from "@/types/crm";

export async function logActivity(
  target: { contactId?: string; dealId?: string; leadId?: string },
  formData: FormData,
) {
  return runAction(async () => {
    const user = await authorize({ activity: ["create"] });
    // Rebuilt from known keys: the argument comes from the client.
    const id = (value?: string) => (value ? String(value) : null);
    const links = { contactId: id(target.contactId), dealId: id(target.dealId), leadId: id(target.leadId) };
    if (!links.contactId && !links.dealId && !links.leadId) {
      throw new ActionError("Choose a contact, deal or lead.");
    }
    await assertLinks(user, links);
    const data = parseForm(activitySchema, formData);
    await prisma.$transaction(async (tx) => {
      await tx.activity.create({ data: { ...data, ...links, ownerId: user.id } });
      if (links.leadId) await refreshScore(tx, links.leadId);
    });
    return { message: "Activity logged" };
  });
}

/** Your own entries; managers and admins can correct anyone's. The timeline marks it as edited. */
export async function updateActivity(id: string, formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ activity: ["update"] });
    const data = parseForm(activitySchema, formData);
    const where = { id: String(id), archivedAt: null, ...ownedBy(user) };
    if (!(await prisma.activity.count({ where }))) throw new ActionError("Activity not found.");
    await prisma.$transaction(async (tx) => {
      const activity = await tx.activity.update({ where, data: { ...data, editedAt: new Date() } });
      if (activity.leadId) await refreshScore(tx, activity.leadId);
      await audit(tx, user, "activity.update", activity.id, `Edited ${activity.type}`);
    });
    return { message: "Activity saved" };
  });
}

/** Reps can read others' entries on their records, but only archive their own. */
export async function setActivityArchived(id: string, archived: boolean) {
  return runAction(async () => {
    const user = await authorize({ activity: ["update"] });
    const where = { id, ...ownedBy(user) };
    if (!(await prisma.activity.count({ where }))) throw new ActionError("Activity not found.");
    await prisma.$transaction(async (tx) => {
      const activity = await tx.activity.update({
        where,
        data: { archivedAt: archived ? new Date() : null },
      });
      if (activity.leadId) await refreshScore(tx, activity.leadId);
      const verb = archived ? "archive" : "restore";
      await audit(tx, user, `activity.${verb}`, id, `${verb} ${activity.type}`);
    });
    return { message: archived ? "Activity archived" : "Activity restored" };
  });
}

export async function deleteActivity(id: string) {
  return runAction(async () => {
    const user = await authorize({ activity: ["delete"] });
    const where = { id, ...ownedBy(user) };
    if (!(await prisma.activity.count({ where }))) throw new ActionError("Activity not found.");
    await prisma.$transaction(async (tx) => {
      const activity = await tx.activity.delete({ where });
      if (activity.leadId) await refreshScore(tx, activity.leadId);
      await audit(tx, user, "activity.delete", id, `Deleted ${activity.type}`);
    });
    return { message: "Activity deleted" };
  });
}
