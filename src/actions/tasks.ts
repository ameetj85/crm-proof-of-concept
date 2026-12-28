"use server";

import { runAction, parseForm } from "@/lib/action";
import { ActionError, authorize, ownedBy, resolveOwner } from "@/lib/access";
import { audit } from "@/lib/audit";
import { assertLinks } from "@/lib/links";
import { notifyAssigned } from "@/lib/notify";
import { prisma } from "@/lib/prisma";
import { taskSchema } from "@/types/crm";

export async function createTask(formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ task: ["create"] });
    const { ownerId, ...data } = parseForm(taskSchema, formData);
    const owner = await resolveOwner(user, ownerId);
    await assertLinks(user, data);
    await prisma.$transaction(async (tx) => {
      const { id } = await tx.task.create({ data: { ...data, ownerId: owner } });
      await notifyAssigned(tx, user, owner, "task", { id, label: data.title });
    });
    return { message: "Task created" };
  });
}

export async function updateTask(id: string, formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ task: ["update"] });
    const { ownerId, ...data } = parseForm(taskSchema, formData);
    const where = { id, ...ownedBy(user) };
    const before = await prisma.task.findFirst({ where });
    if (!before) throw new ActionError("Task not found.");
    const owner = await resolveOwner(user, ownerId, before.ownerId);
    await assertLinks(user, data, before);
    await prisma.$transaction(async (tx) => {
      await tx.task.update({ where, data: { ...data, ownerId: owner } });
      if (owner !== before.ownerId) {
        await notifyAssigned(tx, user, owner, "task", { id, label: data.title });
      }
    });
    return { message: "Task saved" };
  });
}

export async function setTaskDone(id: string, done: boolean) {
  return runAction(async () => {
    const user = await authorize({ task: ["update"] });
    const { count } = await prisma.task.updateMany({
      where: { id, ...ownedBy(user) },
      data: { completedAt: done ? new Date() : null },
    });
    if (!count) throw new ActionError("Task not found.");
    return { message: done ? "Task completed" : "Task reopened" };
  });
}

export async function deleteTask(id: string) {
  return runAction(async () => {
    const user = await authorize({ task: ["delete"] });
    const where = { id, ...ownedBy(user) };
    if (!(await prisma.task.count({ where }))) throw new ActionError("Task not found.");
    await prisma.$transaction(async (tx) => {
      const task = await tx.task.delete({ where });
      await audit(tx, user, "task.delete", id, `Deleted task ${task.title}`);
    });
    return { message: "Task deleted" };
  });
}

export async function setTaskArchived(id: string, archived: boolean) {
  return runAction(async () => {
    const user = await authorize({ task: ["update"] });
    const where = { id, ...ownedBy(user) };
    if (!(await prisma.task.count({ where }))) throw new ActionError("Task not found.");
    await prisma.$transaction(async (tx) => {
      const task = await tx.task.update({
        where,
        data: { archivedAt: archived ? new Date() : null },
      });
      const verb = archived ? "archive" : "restore";
      await audit(tx, user, `task.${verb}`, id, `${verb} task ${task.title}`);
    });
    return { message: archived ? "Task archived" : "Task restored" };
  });
}
