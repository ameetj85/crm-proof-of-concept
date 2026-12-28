"use server";

import { runAction, parseForm } from "@/lib/action";
import { ActionError, authorize, ownedBy, resolveOwner } from "@/lib/access";
import { audit } from "@/lib/audit";
import { customFields, inputName, parseCustom, saveCustom, toCustomValues } from "@/lib/custom-fields";
import { tagConnect } from "@/lib/links";
import { prisma } from "@/lib/prisma";
import { companySchema } from "@/types/crm";

export async function createCompany(formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ company: ["create"] });
    const { tags, ownerId, ...data } = parseForm(companySchema, formData);
    const custom = parseCustom(await customFields("company"), (f) => formData.get(inputName(f)));
    const owner = await resolveOwner(user, ownerId);
    const id = await prisma.$transaction(async (tx) => {
      const row = await tx.company.create({
        data: { ...data, ownerId: owner, tags: { connectOrCreate: tagConnect(tags) } },
      });
      await saveCustom(tx, "company", row.id, custom);
      await audit(tx, user, "company.create", row.id, `Created company ${row.name}`);
      return row.id;
    });
    return { message: "Company created", redirectTo: `/companies/${id}` };
  });
}

export async function updateCompany(id: string, formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ company: ["update"] });
    const { tags, ownerId, ...data } = parseForm(companySchema, formData);
    const where = { id, ...ownedBy(user) };
    const before = await prisma.company.findFirst({ where, include: { customValues: true } });
    if (!before) throw new ActionError("Company not found.");
    const custom = parseCustom(
      await customFields("company"),
      (f) => formData.get(inputName(f)),
      toCustomValues(before.customValues),
    );
    const owner = await resolveOwner(user, ownerId, before.ownerId);
    await prisma.$transaction(async (tx) => {
      const row = await tx.company.update({
        where,
        data: {
          ...data,
          ownerId: owner,
          tags: { set: [], connectOrCreate: tagConnect(tags) },
        },
      });
      await saveCustom(tx, "company", id, custom);
      await audit(tx, user, "company.update", id, `Updated company ${row.name}`);
      if (owner !== before.ownerId) {
        await audit(tx, user, "company.reassign", id, `Reassigned company ${row.name}`);
      }
    });
    return { message: "Company saved" };
  });
}

export async function setCompanyArchived(id: string, archived: boolean) {
  return runAction(async () => {
    const user = await authorize({ company: ["update"] });
    const where = { id, ...ownedBy(user) };
    if (!(await prisma.company.count({ where }))) throw new ActionError("Company not found.");
    await prisma.$transaction(async (tx) => {
      const row = await tx.company.update({
        where,
        data: { archivedAt: archived ? new Date() : null },
      });
      const verb = archived ? "archive" : "restore";
      await audit(tx, user, `company.${verb}`, id, `${verb} company ${row.name}`);
    });
    return { message: archived ? "Company archived" : "Company restored" };
  });
}

export async function deleteCompany(id: string) {
  return runAction(async () => {
    const user = await authorize({ company: ["delete"] });
    const where = { id, ...ownedBy(user) };
    if (!(await prisma.company.count({ where }))) throw new ActionError("Company not found.");
    await prisma.$transaction(async (tx) => {
      const row = await tx.company.delete({ where });
      await audit(tx, user, "company.delete", id, `Deleted company ${row.name}`);
    });
    return { message: "Company deleted", redirectTo: "/companies" };
  });
}
