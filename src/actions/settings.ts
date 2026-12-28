"use server";

import { parseForm, runAction } from "@/lib/action";
import { ActionError, authorize, resolveOwner } from "@/lib/access";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { hashToken, newToken } from "@/lib/tokens";
import { customFieldSchema, playbookItemSchema, routingRuleSchema } from "@/types/crm";

export async function createCustomField(formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ customField: ["manage"] });
    const data = parseForm(customFieldSchema, formData);
    const { entity, label } = data;
    if (await prisma.customField.count({ where: { entity, label } })) {
      throw new ActionError(`There is already a ${entity} field called ${label}.`);
    }
    const position = await prisma.customField.count({ where: { entity } });
    await prisma.$transaction(async (tx) => {
      const field = await tx.customField.create({ data: { ...data, position } });
      await audit(tx, user, "field.create", field.id, `Created ${entity} field ${label}`);
    });
    return { message: "Field created" };
  });
}

/** Label and options only: changing the type could invalidate values already stored. */
export async function updateCustomField(id: string, formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ customField: ["manage"] });
    const before = await prisma.customField.findUnique({ where: { id } });
    if (!before) throw new ActionError("Field not found.");
    formData.set("entity", before.entity);
    formData.set("type", before.type);
    const { label, options } = parseForm(customFieldSchema, formData);
    const taken = await prisma.customField.count({
      where: { entity: before.entity, label, NOT: { id } },
    });
    if (taken) throw new ActionError(`There is already a ${before.entity} field called ${label}.`);
    await prisma.$transaction(async (tx) => {
      await tx.customField.update({ where: { id }, data: { label, options } });
      await audit(tx, user, "field.update", id, `Updated ${before.entity} field ${label}`);
    });
    return { message: "Field saved" };
  });
}

export async function deleteCustomField(id: string) {
  return runAction(async () => {
    const user = await authorize({ customField: ["manage"] });
    await prisma.$transaction(async (tx) => {
      const field = await tx.customField.delete({ where: { id } });
      await audit(tx, user, "field.delete", id, `Deleted ${field.entity} field ${field.label}`);
    });
    return { message: "Field deleted" };
  });
}

export async function savePlaybookItem(stageId: string, id: string | null, formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ pipeline: ["manage"] });
    const data = parseForm(playbookItemSchema, formData);
    await prisma.$transaction(async (tx) => {
      if (id) await tx.playbookItem.update({ where: { id, stageId }, data });
      else {
        const position = await tx.playbookItem.count({ where: { stageId } });
        await tx.playbookItem.create({ data: { ...data, stageId, position } });
      }
      await audit(tx, user, "playbook.update", stageId, `Saved playbook step ${data.title}`);
    });
    return { message: "Step saved" };
  });
}

export async function deletePlaybookItem(id: string) {
  return runAction(async () => {
    const user = await authorize({ pipeline: ["manage"] });
    await prisma.$transaction(async (tx) => {
      const item = await tx.playbookItem.delete({ where: { id } });
      await audit(tx, user, "playbook.delete", item.stageId, `Deleted playbook step ${item.title}`);
    });
    return { message: "Step deleted" };
  });
}

export async function createRoutingRule(formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ leadCapture: ["manage"] });
    const data = parseForm(routingRuleSchema, formData);
    await resolveOwner(user, data.ownerId);
    const last = await prisma.routingRule.aggregate({ _max: { position: true } });
    await prisma.$transaction(async (tx) => {
      const rule = await tx.routingRule.create({
        data: { ...data, position: (last._max.position ?? -1) + 1 },
      });
      await audit(tx, user, "routing.create", rule.id, `Route ${data.field} "${data.value}"`);
    });
    return { message: "Rule added" };
  });
}

export async function deleteRoutingRule(id: string) {
  return runAction(async () => {
    const user = await authorize({ leadCapture: ["manage"] });
    await prisma.$transaction(async (tx) => {
      const rule = await tx.routingRule.delete({ where: { id } });
      await audit(tx, user, "routing.delete", id, `Stopped routing ${rule.field} "${rule.value}"`);
    });
    return { message: "Rule deleted" };
  });
}

export async function createApiKey(formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ leadCapture: ["manage"] });
    const name = String(formData.get("name") ?? "")
      .trim()
      .slice(0, 100);
    if (!name) throw new ActionError("Name the system that will use this key.");
    const token = `crm_${newToken()}`;
    await prisma.$transaction(async (tx) => {
      const key = await tx.apiKey.create({ data: { name, keyHash: hashToken(token) } });
      await audit(tx, user, "apikey.create", key.id, `Created API key ${name}`);
    });
    return { secret: { label: "Copy this key now. It won't be shown again.", value: token } };
  });
}

export async function revokeApiKey(id: string) {
  return runAction(async () => {
    const user = await authorize({ leadCapture: ["manage"] });
    await prisma.$transaction(async (tx) => {
      const key = await tx.apiKey.update({ where: { id }, data: { revokedAt: new Date() } });
      await audit(tx, user, "apikey.revoke", id, `Revoked API key ${key.name}`);
    });
    return { message: "Key revoked" };
  });
}
