"use server";

import { parseForm, runAction } from "@/lib/action";
import { ActionError, requireUser } from "@/lib/access";
import { listQuery, readQuery } from "@/lib/list-query";
import { prisma } from "@/lib/prisma";
import { LISTS, savedFilterSchema, type ListName } from "@/types/crm";

// Each person's own settings. They aren't CRM records, so there are no role checks and no audit log.

/** Saving under a name that's already used replaces it. */
export async function saveFilter(list: ListName, query: string, formData: FormData) {
  return runAction(async () => {
    const user = await requireUser();
    const { name } = parseForm(savedFilterSchema, formData);
    if (!LISTS.includes(list)) throw new ActionError("Unknown list.");
    const clean = listQuery(readQuery(String(query)).params);
    if (!clean || clean.length > 2000) throw new ActionError("Choose at least one filter first.");
    const key = { userId: user.id, list, name };
    await prisma.savedFilter.upsert({
      where: { userId_list_name: key },
      update: { query: clean },
      create: { ...key, query: clean },
    });
    return { message: `Saved "${name}"` };
  });
}

export async function removeFilter(id: string) {
  return runAction(async () => {
    const user = await requireUser();
    await prisma.savedFilter.deleteMany({ where: { id: String(id), userId: user.id } });
    return { message: "Saved filter removed" };
  });
}

/** One notification, or all of them. */
export async function markRead(id?: string) {
  return runAction(async () => {
    const user = await requireUser();
    await prisma.notification.updateMany({
      where: { userId: user.id, readAt: null, ...(id ? { id: String(id) } : {}) },
      data: { readAt: new Date() },
    });
    return {};
  });
}

export async function setTaskEmails(on: boolean) {
  return runAction(async () => {
    const user = await requireUser();
    await prisma.user.update({ where: { id: user.id }, data: { taskEmails: on === true } });
    return { message: on ? "Task emails turned on" : "Task emails turned off" };
  });
}
