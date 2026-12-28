"use server";

import { runAction, parseForm } from "@/lib/action";
import { ActionError, authorize, ownedBy, resolveOwner } from "@/lib/access";
import { audit } from "@/lib/audit";
import { customFields, inputName, parseCustom, saveCustom, toCustomValues } from "@/lib/custom-fields";
import { duplicateWarning } from "@/lib/duplicates";
import { assertLinks, tagConnect } from "@/lib/links";
import { phoneKey } from "@/lib/phone";
import { prisma } from "@/lib/prisma";
import { contactSchema } from "@/types/crm";

export async function createContact(formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ contact: ["create"] });
    const { tags, ownerId, ...data } = parseForm(contactSchema, formData);
    const custom = parseCustom(await customFields("contact"), (f) => formData.get(inputName(f)));
    const owner = await resolveOwner(user, ownerId);
    await assertLinks(user, data);
    const confirm = await duplicateWarning(user, data, formData.get("confirmed"));
    if (confirm) return { confirm };
    const id = await prisma.$transaction(async (tx) => {
      const row = await tx.contact.create({
        data: {
          ...data,
          phoneKey: phoneKey(data.phone),
          ownerId: owner,
          tags: { connectOrCreate: tagConnect(tags) },
        },
      });
      await saveCustom(tx, "contact", row.id, custom);
      await audit(tx, user, "contact.create", row.id, `Created contact ${row.firstName} ${row.lastName}`);
      return row.id;
    });
    return { message: "Contact created", redirectTo: `/contacts/${id}` };
  });
}

export async function updateContact(id: string, formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ contact: ["update"] });
    const { tags, ownerId, ...data } = parseForm(contactSchema, formData);
    const where = { id, ...ownedBy(user) };
    const before = await prisma.contact.findFirst({ where, include: { customValues: true } });
    if (!before) throw new ActionError("Contact not found.");
    const custom = parseCustom(
      await customFields("contact"),
      (f) => formData.get(inputName(f)),
      toCustomValues(before.customValues),
    );
    const owner = await resolveOwner(user, ownerId, before.ownerId);
    await assertLinks(user, data, before);
    await prisma.$transaction(async (tx) => {
      const row = await tx.contact.update({
        where,
        data: {
          ...data,
          phoneKey: phoneKey(data.phone),
          ownerId: owner,
          tags: { set: [], connectOrCreate: tagConnect(tags) },
        },
      });
      await saveCustom(tx, "contact", id, custom);
      await audit(tx, user, "contact.update", id, `Updated contact ${row.firstName} ${row.lastName}`);
      if (owner !== before.ownerId) {
        await audit(tx, user, "contact.reassign", id, `Reassigned contact ${row.firstName} ${row.lastName}`);
      }
    });
    return { message: "Contact saved" };
  });
}

export async function setContactArchived(id: string, archived: boolean) {
  return runAction(async () => {
    const user = await authorize({ contact: ["update"] });
    const where = { id, ...ownedBy(user) };
    if (!(await prisma.contact.count({ where }))) throw new ActionError("Contact not found.");
    await prisma.$transaction(async (tx) => {
      const row = await tx.contact.update({
        where,
        data: { archivedAt: archived ? new Date() : null, ...(archived ? {} : { mergedIntoId: null }) },
      });
      const verb = archived ? "archive" : "restore";
      await audit(tx, user, `contact.${verb}`, id, `${verb} contact ${row.firstName} ${row.lastName}`);
    });
    return { message: archived ? "Contact archived" : "Contact restored" };
  });
}

export async function deleteContact(id: string) {
  return runAction(async () => {
    const user = await authorize({ contact: ["delete"] });
    const where = { id, ...ownedBy(user) };
    if (!(await prisma.contact.count({ where }))) throw new ActionError("Contact not found.");
    await prisma.$transaction(async (tx) => {
      const row = await tx.contact.delete({ where });
      // Drop timeline entries that no longer belong to any record.
      await tx.activity.deleteMany({ where: { contactId: null, dealId: null, leadId: null } });
      await audit(tx, user, "contact.delete", id, `Deleted contact ${row.firstName} ${row.lastName}`);
    });
    return { message: "Contact deleted", redirectTo: "/contacts" };
  });
}

const MERGE_FIELDS = ["firstName", "lastName", "email", "phone", "role", "companyId", "ownerId"] as const;

/**
 * Merges `dropId` into `keepId`. For each field the form says which contact's value to keep.
 * The dropped contact is archived, not deleted, so a wrong merge can be looked up afterwards.
 */
export async function mergeContacts(keepId: string, dropId: string, formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ contact: ["update"] });
    const load = (id: string) =>
      prisma.contact.findFirst({
        where: { id: String(id), archivedAt: null, ...ownedBy(user) },
        include: { tags: true, customValues: true },
      });
    const [keep, drop] = await Promise.all([load(keepId), load(dropId)]);
    if (!keep || !drop || keep.id === drop.id) throw new ActionError("Contact not found.");

    const pick = (name: string) => (formData.get(name) === "drop" ? drop : keep);
    const data = Object.fromEntries(MERGE_FIELDS.map((f) => [f, pick(f)[f]]));
    const custom = new Map(
      (await customFields("contact")).map((f) => [
        f.id,
        toCustomValues(pick(inputName(f)).customValues).get(f.id) ?? "",
      ]),
    );
    const move = { where: { contactId: drop.id }, data: { contactId: keep.id } };
    await prisma.$transaction(async (tx) => {
      await tx.contact.update({
        where: { id: keep.id },
        data: {
          ...data,
          phoneKey: pick("phone").phoneKey,
          // A "no" from either one counts, and any answer beats none.
          ...(drop.consent === "withdrawn" || keep.consent === "unknown"
            ? { consent: drop.consent, consentAt: drop.consentAt, consentNote: drop.consentNote }
            : {}),
          tags: { connect: drop.tags.map((t) => ({ id: t.id })) },
        },
      });
      await saveCustom(tx, "contact", keep.id, custom);
      await tx.activity.updateMany(move);
      await tx.task.updateMany(move);
      await tx.deal.updateMany(move);
      await tx.lead.updateMany(move);
      await tx.attachment.updateMany(move);
      await tx.contact.update({
        where: { id: drop.id },
        data: { archivedAt: new Date(), mergedIntoId: keep.id },
      });
      const name = (c: typeof keep) => `${c.firstName} ${c.lastName}`;
      await audit(tx, user, "contact.merge", keep.id, `Merged contact ${name(drop)} into ${name(keep)}`);
    });
    return { message: "Contacts merged", redirectTo: `/contacts/${keep.id}` };
  });
}
