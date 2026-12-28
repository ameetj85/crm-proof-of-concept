"use server";

import { headers } from "next/headers";
import { parseForm, runAction } from "@/lib/action";
import { ActionError, authorize, ownedBy, resolveOwner } from "@/lib/access";
import { audit } from "@/lib/audit";
import {
  copyLeadCustom,
  customFields,
  inputName,
  parseCustom,
  saveCustom,
  toCustomValues,
} from "@/lib/custom-fields";
import { onStageEntered } from "@/lib/deal-stage";
import { duplicateWarning } from "@/lib/duplicates";
import { fullName } from "@/lib/format";
import { captureLead, refreshScore } from "@/lib/leads";
import { assertLinks } from "@/lib/links";
import { notifyAssigned } from "@/lib/notify";
import { phoneKey } from "@/lib/phone";
import { prisma } from "@/lib/prisma";
import { allowRequest } from "@/lib/rate-limit";
import { captureSchema, convertSchema, leadSchema } from "@/types/crm";

/** Public: anyone can call this. It reveals nothing about existing leads. */
export async function submitLeadForm(source: string, formData: FormData) {
  return runAction(async () => {
    const thanks = { redirectTo: "/forms/lead?sent=1" };
    // Hidden from people; bots fill it in. Pretend it worked.
    if (formData.get("website")) return thanks;
    const ip = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
    if (!allowRequest(`lead-form:${ip}`)) {
      throw new ActionError("Too many submissions. Please try again in a few minutes.");
    }
    const input = parseForm(captureSchema, formData);
    await captureLead({ ...input, source: String(source).slice(0, 100) || null }, "web form");
    return thanks;
  });
}

export async function createLead(formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ lead: ["create"] });
    const { ownerId, ...data } = parseForm(leadSchema, formData);
    const custom = parseCustom(await customFields("lead"), (f) => formData.get(inputName(f)));
    const owner = await resolveOwner(user, ownerId);
    const id = await prisma.$transaction(async (tx) => {
      const lead = await tx.lead.create({ data: { ...data, ownerId: owner } });
      await saveCustom(tx, "lead", lead.id, custom);
      await refreshScore(tx, lead.id);
      await audit(tx, user, "lead.create", lead.id, `Created lead ${fullName(lead)}`);
      await notifyAssigned(tx, user, owner, "lead", { id: lead.id, label: fullName(lead) });
      return lead.id;
    });
    return { message: "Lead created", redirectTo: `/leads/${id}` };
  });
}

export async function updateLead(id: string, formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ lead: ["update"] });
    const { ownerId, ...data } = parseForm(leadSchema, formData);
    const where = { id, ...ownedBy(user) };
    const before = await prisma.lead.findFirst({ where, include: { customValues: true } });
    if (!before) throw new ActionError("Lead not found.");
    if (before.convertedAt) throw new ActionError("This lead has already been converted.");
    const custom = parseCustom(
      await customFields("lead"),
      (f) => formData.get(inputName(f)),
      toCustomValues(before.customValues),
    );
    const owner = await resolveOwner(user, ownerId, before.ownerId);
    await prisma.$transaction(async (tx) => {
      await tx.lead.update({ where, data: { ...data, ownerId: owner } });
      await saveCustom(tx, "lead", id, custom);
      await refreshScore(tx, id);
      await audit(tx, user, "lead.update", id, `Updated lead ${fullName(data)}`);
      if (owner !== before.ownerId) {
        await audit(tx, user, "lead.reassign", id, `Reassigned lead ${fullName(data)}`);
        await notifyAssigned(tx, user, owner, "lead", { id, label: fullName(data) });
      }
    });
    return { message: "Lead saved" };
  });
}

export async function setLeadArchived(id: string, archived: boolean) {
  return runAction(async () => {
    const user = await authorize({ lead: ["update"] });
    const where = { id, ...ownedBy(user) };
    if (!(await prisma.lead.count({ where }))) throw new ActionError("Lead not found.");
    await prisma.$transaction(async (tx) => {
      const lead = await tx.lead.update({
        where,
        data: { archivedAt: archived ? new Date() : null },
      });
      const verb = archived ? "archive" : "restore";
      await audit(tx, user, `lead.${verb}`, id, `${verb} lead ${fullName(lead)}`);
    });
    return { message: archived ? "Lead archived" : "Lead restored" };
  });
}

export async function deleteLead(id: string) {
  return runAction(async () => {
    const user = await authorize({ lead: ["delete"] });
    const where = { id, ...ownedBy(user) };
    if (!(await prisma.lead.count({ where }))) throw new ActionError("Lead not found.");
    await prisma.$transaction(async (tx) => {
      const lead = await tx.lead.delete({ where });
      // Drop timeline entries that no longer belong to any record.
      await tx.activity.deleteMany({ where: { contactId: null, dealId: null, leadId: null } });
      await audit(tx, user, "lead.delete", id, `Deleted lead ${fullName(lead)}`);
    });
    return { message: "Lead deleted", redirectTo: "/leads" };
  });
}

/** Turns a qualified lead into a deal, creating or linking its contact and company. */
export async function convertLead(id: string, formData: FormData) {
  return runAction(async () => {
    const user = await authorize({
      lead: ["update"],
      contact: ["create"],
      company: ["create"],
      deal: ["create"],
    });
    const input = parseForm(convertSchema, formData);
    await assertLinks(user, { contactId: input.contactId, companyId: input.companyId });
    const stage = await prisma.pipelineStage.findUnique({ where: { id: input.stageId } });
    if (stage?.type !== "open") throw new ActionError("Choose an open stage.");
    if (!input.contactId) {
      const lead = await prisma.lead.findFirst({ where: { id, ...ownedBy(user) } });
      const confirm = lead && (await duplicateWarning(user, lead, formData.get("confirmed")));
      if (confirm) return { confirm };
    }

    const dealId = await prisma.$transaction(async (tx) => {
      const lead = await tx.lead.findFirst({ where: { id, ...ownedBy(user) } });
      if (!lead) throw new ActionError("Lead not found.");
      if (lead.status !== "qualified") throw new ActionError("Only qualified leads can be converted.");
      const { ownerId } = lead;

      const existing = input.contactId
        ? await tx.contact.findUniqueOrThrow({ where: { id: input.contactId } })
        : null;
      let companyId = input.companyId ?? existing?.companyId ?? null;
      if (!companyId && lead.companyName) {
        companyId = (await tx.company.create({ data: { name: lead.companyName, ownerId } })).id;
      }
      const contact =
        existing ??
        (await tx.contact.create({
          data: {
            firstName: lead.firstName,
            lastName: lead.lastName,
            email: lead.email,
            phone: lead.phone,
            phoneKey: phoneKey(lead.phone),
            role: lead.jobTitle,
            companyId,
            ownerId,
            consent: lead.consent,
            consentAt: lead.consentAt,
            consentNote: lead.consentNote,
          },
        }));
      if (!existing) await copyLeadCustom(tx, id, "contact", contact.id);
      const deal = await tx.deal.create({
        data: {
          title: input.title,
          value: input.value,
          closeDate: input.closeDate,
          stageId: stage.id,
          contactId: contact.id,
          companyId,
          ownerId,
        },
      });
      await copyLeadCustom(tx, id, "deal", deal.id);
      await onStageEntered(tx, deal.id, ownerId, stage);
      // The history follows the person onto the new records.
      await tx.activity.updateMany({
        where: { leadId: id },
        data: { contactId: contact.id, dealId: deal.id },
      });
      await tx.lead.update({
        where: { id },
        data: {
          status: "converted",
          convertedAt: new Date(),
          contactId: contact.id,
          companyId,
          dealId: deal.id,
        },
      });
      await audit(tx, user, "lead.convert", id, `Converted lead ${fullName(lead)} to deal ${deal.title}`);
      await notifyAssigned(tx, user, ownerId, "deal", { id: deal.id, label: deal.title });
      return deal.id;
    });
    return { message: "Lead converted", redirectTo: `/deals/${dealId}` };
  });
}
