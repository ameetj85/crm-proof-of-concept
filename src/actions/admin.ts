"use server";

import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { z } from "zod";
import { runAction, parseForm } from "@/lib/action";
import { ActionError, authorize } from "@/lib/access";
import { audit } from "@/lib/audit";
import { auth } from "@/lib/auth";
import { ROLES } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { RESET_MINUTES } from "@/lib/password-reset-email";
import { createPasswordResetLink, turnOffTwoFactor } from "@/lib/recovery";
import { stageSchema } from "@/types/crm";

/** Better Auth checks the caller's permission again and writes the audit entry (see lib/auth.ts). */
async function callAuth(fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (error) {
    if (error instanceof APIError) throw new ActionError(error.message);
    throw error;
  }
}

export async function setUserRole(userId: string, role: string) {
  return runAction(async () => {
    await authorize({ user: ["set-role"] });
    const parsed = z.enum(ROLES).safeParse(role);
    if (!parsed.success) throw new ActionError("Unknown role.");
    const h = await headers();
    await callAuth(() => auth.api.setRole({ body: { userId, role: parsed.data }, headers: h }));
    return { message: "Role updated" };
  });
}

export async function setUserBanned(userId: string, banned: boolean) {
  return runAction(async () => {
    await authorize({ user: ["ban"] });
    const h = await headers();
    await callAuth(() =>
      banned
        ? auth.api.banUser({ body: { userId }, headers: h })
        : auth.api.unbanUser({ body: { userId }, headers: h }),
    );
    return { message: banned ? "User banned" : "User unbanned" };
  });
}

/** Someone else's account. People manage their own on the account page, with their password. */
async function otherUser(adminId: string, userId: string) {
  const target = await prisma.user.findUnique({ where: { id: String(userId) } });
  if (!target || target.id === adminId) throw new ActionError("User not found.");
  return target;
}

/** For when the "Forgot password" email doesn't arrive. */
export async function createResetLink(userId: string) {
  return runAction(async () => {
    const admin = await authorize({ user: ["set-password"] });
    const target = await otherUser(admin.id, userId);
    const value = await createPasswordResetLink(target.id);
    await audit(
      prisma,
      admin,
      "user.reset-link",
      target.id,
      `Created a password reset link for ${target.email}`,
    );
    return {
      secret: {
        label: `Send this link to ${target.name} privately. It works once, for ${RESET_MINUTES} minutes.`,
        value,
      },
    };
  });
}

/** For a lost phone. Admins then have to set it up again before they can do anything else. */
export async function resetTwoFactor(userId: string) {
  return runAction(async () => {
    const admin = await authorize({ user: ["set-password"] });
    const target = await otherUser(admin.id, userId);
    await prisma.$transaction(async (tx) => {
      await turnOffTwoFactor(tx, target.id);
      await audit(tx, admin, "user.reset-two-factor", target.id, `Turned off two-factor for ${target.email}`);
    });
    return { message: "Two-factor sign-in turned off" };
  });
}

async function assertNameFree(name: string, exceptId?: string) {
  const taken = await prisma.pipelineStage.count({ where: { name, NOT: { id: exceptId ?? "" } } });
  if (taken) throw new ActionError("A stage with that name already exists.");
}

export async function createStage(formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ pipeline: ["manage"] });
    const data = parseForm(stageSchema, formData);
    await assertNameFree(data.name);
    await prisma.$transaction(async (tx) => {
      const last = await tx.pipelineStage.aggregate({ _max: { position: true } });
      const stage = await tx.pipelineStage.create({
        data: { ...data, position: (last._max.position ?? -1) + 1 },
      });
      await audit(tx, user, "stage.create", stage.id, `Created stage ${stage.name}`);
    });
    return { message: "Stage created" };
  });
}

export async function updateStage(id: string, formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ pipeline: ["manage"] });
    const data = parseForm(stageSchema, formData);
    await assertNameFree(data.name, id);
    await prisma.$transaction(async (tx) => {
      const before = await tx.pipelineStage.findUnique({
        where: { id },
        include: { _count: { select: { deals: true } } },
      });
      if (!before) throw new ActionError("Stage not found.");
      if (before.type !== data.type && before._count.deals > 0) {
        // Would silently turn open deals into won or lost ones.
        throw new ActionError("Move this stage's deals elsewhere before changing its type.");
      }
      await tx.pipelineStage.update({ where: { id }, data });
      if (!(await tx.pipelineStage.count({ where: { type: "open" } }))) {
        throw new ActionError("The pipeline needs at least one open stage.");
      }
      await audit(tx, user, "stage.update", id, `Updated stage ${data.name}`);
    });
    return { message: "Stage saved" };
  });
}

export async function moveStage(id: string, direction: "up" | "down") {
  return runAction(async () => {
    const user = await authorize({ pipeline: ["manage"] });
    await prisma.$transaction(async (tx) => {
      const stages = await tx.pipelineStage.findMany({ orderBy: { position: "asc" } });
      const from = stages.findIndex((s) => s.id === id);
      const to = direction === "up" ? from - 1 : from + 1;
      if (from < 0 || !stages[to]) return;
      [stages[from], stages[to]] = [stages[to], stages[from]];
      for (const [position, stage] of stages.entries()) {
        await tx.pipelineStage.update({ where: { id: stage.id }, data: { position } });
      }
      await audit(tx, user, "stage.reorder", id, `Moved stage ${stages[to].name} ${direction}`);
    });
    return {};
  });
}

export async function deleteStage(id: string) {
  return runAction(async () => {
    const user = await authorize({ pipeline: ["manage"] });
    await prisma.$transaction(async (tx) => {
      const stage = await tx.pipelineStage.findUnique({
        where: { id },
        include: { _count: { select: { deals: true } } },
      });
      if (!stage) throw new ActionError("Stage not found.");
      if (stage._count.deals) {
        throw new ActionError(
          `${stage.name} still has ${stage._count.deals} deal(s), including archived ones. Move them first.`,
        );
      }
      await tx.pipelineStage.delete({ where: { id } });
      if (!(await tx.pipelineStage.count({ where: { type: "open" } }))) {
        throw new ActionError("The pipeline needs at least one open stage.");
      }
      await audit(tx, user, "stage.delete", id, `Deleted stage ${stage.name}`);
    });
    return { message: "Stage deleted" };
  });
}
