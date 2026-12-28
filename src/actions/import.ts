"use server";

import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { runAction } from "@/lib/action";
import { ActionError, authorize, isRep, readableCompany, type CurrentUser } from "@/lib/access";
import { audit } from "@/lib/audit";
import { cell, fromCsv } from "@/lib/csv";
import { customFields, parseCustom, saveCustom } from "@/lib/custom-fields";
import { matching } from "@/lib/duplicates";
import { refreshScore } from "@/lib/leads";
import { tagConnect } from "@/lib/links";
import { notify } from "@/lib/notify";
import { phoneKey } from "@/lib/phone";
import { prisma } from "@/lib/prisma";
import { companySchema, contactSchema, leadSchema, type ImportReport } from "@/types/crm";

const MAX_ROWS = 2000;
type Row = Record<string, string>;
type Importer = (row: Row) => Promise<"created" | "duplicate">;
type Assigned = Map<string, number>; // owner id -> new leads

/** Imports valid rows, skips duplicates, and reports bad rows by their line in the file. */
export async function importCsv(entity: "contacts" | "companies" | "leads", formData: FormData) {
  return runAction(async () => {
    const user = await authorize(
      entity === "contacts"
        ? { contact: ["create"], company: ["create"] }
        : entity === "companies"
          ? { company: ["create"] }
          : { lead: ["create"] },
    );
    const file = formData.get("file");
    if (!(file instanceof File) || !file.size) throw new ActionError("Choose a CSV file.");
    const { rows, fatal } = fromCsv(await file.text());
    if (fatal) throw new ActionError(`That file isn't valid CSV: ${fatal}.`);
    if (!rows.length) throw new ActionError("The file has no rows below the header.");
    if (rows.length > MAX_ROWS) throw new ActionError(`Import at most ${MAX_ROWS} rows at a time.`);

    const assigned: Assigned = new Map();
    const importRow = await {
      contacts: contactImporter,
      companies: companyImporter,
      leads: leadImporter,
    }[entity](user, assigned);
    const report: ImportReport = { created: 0, duplicates: 0, errors: [] };
    for (const [i, row] of rows.entries()) {
      try {
        if ((await importRow(row)) === "created") report.created++;
        else report.duplicates++;
      } catch (error) {
        if (!(error instanceof z.ZodError) && !(error instanceof ActionError)) throw error;
        const message = error instanceof z.ZodError ? error.issues[0].message : error.message;
        report.errors.push({ row: i + 2, message }); // +2: header line, and counting from 1
      }
    }
    await audit(prisma, user, "import.create", entity, `Imported ${report.created} ${entity}`);
    for (const [ownerId, count] of assigned) {
      if (ownerId === user.id) continue;
      await notify(prisma, ownerId, {
        message: `${user.name} imported ${count} ${count === 1 ? "lead" : "leads"} for you`,
        href: "/leads",
      });
    }
    return { report };
  });
}

/** SQLite's "=" is case-sensitive but LIKE isn't, so narrow with LIKE and compare here. */
async function findCompany(tx: Prisma.TransactionClient, user: CurrentUser, name: string) {
  const similar = await tx.company.findMany({
    where: { AND: [{ name: { contains: name }, archivedAt: null }, readableCompany(user)] },
    select: { id: true, name: true },
  });
  return similar.find((c) => c.name.toLowerCase() === name.toLowerCase());
}

/** Managers and admins may assign rows with an "Owner email" column. Reps always own their imports. */
async function ownerResolver(user: CurrentUser) {
  if (isRep(user)) return () => user.id;
  const users = await prisma.user.findMany({ where: { NOT: { banned: true } } });
  const byEmail = new Map(users.map((u) => [u.email, u.id]));
  return (row: Row) => {
    const email = cell(row, "Owner email").toLowerCase();
    const id = email ? byEmail.get(email) : user.id;
    if (!id) throw new ActionError(`No active user with the email ${email}`);
    return id;
  };
}

async function contactImporter(user: CurrentUser): Promise<Importer> {
  const [fields, ownerOf] = await Promise.all([customFields("contact"), ownerResolver(user)]);
  return async (row) => {
    const { tags, ...data } = contactSchema.omit({ ownerId: true, companyId: true }).parse({
      firstName: cell(row, "First name"),
      lastName: cell(row, "Last name", "Surname"),
      email: cell(row, "Email", "Email address"),
      phone: cell(row, "Phone", "Phone number", "Mobile"),
      role: cell(row, "Job title", "Title", "Role"),
      tags: cell(row, "Tags"),
    });
    const custom = parseCustom(fields, (f) => cell(row, f.label));
    const ownerId = ownerOf(row);
    const duplicate = matching(data);
    if (duplicate && (await prisma.contact.count({ where: duplicate }))) return "duplicate";

    const companyName = cell(row, "Company", "Company name");
    await prisma.$transaction(async (tx) => {
      let companyId: string | null = null;
      if (companyName) {
        const existing = await findCompany(tx, user, companyName);
        companyId = existing?.id ?? (await tx.company.create({ data: { name: companyName, ownerId } })).id;
      }
      const contact = await tx.contact.create({
        data: {
          ...data,
          phoneKey: phoneKey(data.phone),
          companyId,
          ownerId,
          tags: { connectOrCreate: tagConnect(tags) },
        },
      });
      await saveCustom(tx, "contact", contact.id, custom);
    });
    return "created";
  };
}

async function companyImporter(user: CurrentUser): Promise<Importer> {
  const [fields, ownerOf] = await Promise.all([customFields("company"), ownerResolver(user)]);
  return async (row) => {
    const { tags, ...data } = companySchema.omit({ ownerId: true }).parse({
      name: cell(row, "Name", "Company", "Company name"),
      domain: cell(row, "Domain", "Website"),
      industry: cell(row, "Industry"),
      tags: cell(row, "Tags"),
    });
    const custom = parseCustom(fields, (f) => cell(row, f.label));
    const ownerId = ownerOf(row);
    if (await findCompany(prisma, user, data.name)) return "duplicate";
    if (data.domain) {
      const where = { AND: [{ domain: data.domain, archivedAt: null }, readableCompany(user)] };
      if (await prisma.company.count({ where })) return "duplicate";
    }
    await prisma.$transaction(async (tx) => {
      const company = await tx.company.create({
        data: { ...data, ownerId, tags: { connectOrCreate: tagConnect(tags) } },
      });
      await saveCustom(tx, "company", company.id, custom);
    });
    return "created";
  };
}

async function leadImporter(user: CurrentUser, assigned: Assigned): Promise<Importer> {
  const [fields, ownerOf] = await Promise.all([customFields("lead"), ownerResolver(user)]);
  return async (row) => {
    const data = leadSchema.omit({ ownerId: true }).parse({
      firstName: cell(row, "First name"),
      lastName: cell(row, "Last name", "Surname"),
      email: cell(row, "Email", "Email address"),
      phone: cell(row, "Phone", "Phone number", "Mobile"),
      companyName: cell(row, "Company", "Company name"),
      jobTitle: cell(row, "Job title", "Title"),
      companySize: cell(row, "Company size", "Employees"),
      territory: cell(row, "Territory", "Region", "Country"),
      source: cell(row, "Source") || "import",
    });
    const custom = parseCustom(fields, (f) => cell(row, f.label));
    const ownerId = ownerOf(row);
    if (data.email) {
      const open = { email: data.email, archivedAt: null, convertedAt: null };
      if (await prisma.lead.count({ where: open })) return "duplicate";
    }
    await prisma.$transaction(async (tx) => {
      const lead = await tx.lead.create({ data: { ...data, ownerId } });
      await saveCustom(tx, "lead", lead.id, custom);
      await refreshScore(tx, lead.id);
    });
    assigned.set(ownerId, (assigned.get(ownerId) ?? 0) + 1);
    return "created";
  };
}
