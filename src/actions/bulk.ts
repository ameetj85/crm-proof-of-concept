"use server";

import type { Prisma } from "@/generated/prisma/client";
import { parseForm, runAction } from "@/lib/action";
import { ActionError, authorize, ownedBy, resolveOwner, type CurrentUser } from "@/lib/access";
import { auditMany } from "@/lib/audit";
import { companyWhere, contactWhere, dealWhere, leadWhere, taskWhere } from "@/lib/filters";
import { fullName } from "@/lib/format";
import { tagConnect } from "@/lib/links";
import { readQuery } from "@/lib/list-query";
import { notify, notifyAssigned } from "@/lib/notify";
import { prisma } from "@/lib/prisma";
import {
  bulkOwnerSchema,
  bulkSelectionSchema,
  bulkTagSchema,
  type BulkSelection,
  type ListName,
} from "@/types/crm";

type Tx = Prisma.TransactionClient;
type Row = { id: string; ownerId: string; label: string; converted?: boolean };
type Change = { ownerId: string } | { archivedAt: Date | null };

const MAX_ROWS = 5000;
const LONG = { timeout: 60_000 };

const LISTS: Record<
  ListName,
  {
    entity: "lead" | "contact" | "company" | "deal" | "task";
    find: (tx: Tx, user: CurrentUser, selection: BulkSelection) => Promise<Row[]>;
    update: (tx: Tx, ids: string[], data: Change) => Promise<unknown>;
  }
> = {
  leads: {
    entity: "lead",
    find: async (tx, user, selection) =>
      (
        await tx.lead.findMany({
          where: {
            AND: [
              ownedBy(user),
              ticked(selection) ?? leadWhere(user, filter(selection).get, filter(selection).params),
            ],
          },
          take: MAX_ROWS + 1,
        })
      ).map((l) => ({ ...l, label: fullName(l), converted: l.convertedAt !== null })),
    update: (tx, ids, data) => tx.lead.updateMany({ where: { id: { in: ids } }, data }),
  },
  contacts: {
    entity: "contact",
    find: async (tx, user, selection) => {
      const { get, params } = filter(selection);
      const where = { AND: [ownedBy(user), ticked(selection) ?? contactWhere(user, get, params)] };
      return (await tx.contact.findMany({ where, take: MAX_ROWS + 1 })).map((c) => ({
        ...c,
        label: fullName(c),
      }));
    },
    update: (tx, ids, data) =>
      tx.contact.updateMany({
        where: { id: { in: ids } },
        // A restored contact is no longer the losing half of a merge.
        data: "archivedAt" in data && !data.archivedAt ? { ...data, mergedIntoId: null } : data,
      }),
  },
  companies: {
    entity: "company",
    find: async (tx, user, selection) => {
      const { get, params } = filter(selection);
      const where = { AND: [ownedBy(user), ticked(selection) ?? companyWhere(user, get, params)] };
      return (await tx.company.findMany({ where, take: MAX_ROWS + 1 })).map((c) => ({ ...c, label: c.name }));
    },
    update: (tx, ids, data) => tx.company.updateMany({ where: { id: { in: ids } }, data }),
  },
  deals: {
    entity: "deal",
    find: async (tx, user, selection) =>
      (
        await tx.deal.findMany({
          where: {
            AND: [
              ownedBy(user),
              ticked(selection) ?? dealWhere(user, filter(selection).get, filter(selection).params),
            ],
          },
          take: MAX_ROWS + 1,
        })
      ).map((d) => ({ ...d, label: d.title })),
    update: (tx, ids, data) => tx.deal.updateMany({ where: { id: { in: ids } }, data }),
  },
  tasks: {
    entity: "task",
    find: async (tx, user, selection) =>
      (
        await tx.task.findMany({
          where: { AND: [ownedBy(user), ticked(selection) ?? taskWhere(user, filter(selection).get)] },
          take: MAX_ROWS + 1,
        })
      ).map((t) => ({ ...t, label: t.title })),
    update: (tx, ids, data) => tx.task.updateMany({ where: { id: { in: ids } }, data }),
  },
};

const ticked = (selection: BulkSelection) => ("ids" in selection ? { id: { in: selection.ids } } : undefined);
const filter = (selection: BulkSelection) => readQuery("query" in selection ? selection.query : "");

/** The arguments come from the client, so nothing about them is trusted. */
function listOf(name: string) {
  if (!Object.hasOwn(LISTS, name)) throw new ActionError("Unknown list.");
  return LISTS[name as ListName];
}

/** The chosen records the user may change. */
async function load(tx: Tx, user: CurrentUser, list: (typeof LISTS)[ListName], selection: BulkSelection) {
  const parsed = bulkSelectionSchema.safeParse(selection);
  if (!parsed.success) throw new ActionError("Select at least one row.");
  const rows = await list.find(tx, user, parsed.data);
  if (!rows.length) throw new ActionError("None of those records can be changed.");
  if (rows.length > MAX_ROWS) throw new ActionError(`Change at most ${MAX_ROWS} records at a time.`);
  return rows;
}

/** SQLite limits how many values one statement can take. */
async function inChunks(rows: { id: string }[], run: (ids: string[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += 500) await run(rows.slice(i, i + 500).map((r) => r.id));
}

const counted = (n: number, name: ListName) => `${n} ${n === 1 ? LISTS[name].entity : name}`;

export async function bulkReassign(name: ListName, selection: BulkSelection, formData: FormData) {
  return runAction(async () => {
    const list = listOf(name);
    const { entity } = list;
    const user = await authorize({ [entity]: ["reassign"] });
    const ownerId = await resolveOwner(user, parseForm(bulkOwnerSchema, formData).ownerId);
    return prisma.$transaction(async (tx) => {
      const all = await load(tx, user, list, selection);
      // A converted lead is history; its contact and deal are what still need an owner.
      const converted = all.filter((r) => r.converted).length;
      const rows = all.filter((r) => !r.converted && r.ownerId !== ownerId);
      const skipped = converted ? ` ${converted} already converted, so left alone.` : "";
      if (!rows.length) return { message: `Nothing to reassign.${skipped}` };
      await inChunks(rows, (ids) => list.update(tx, ids, { ownerId }));
      await auditMany(
        tx,
        user,
        `${entity}.reassign`,
        rows.map((r) => ({ id: r.id, summary: `Reassigned ${entity} ${r.label}` })),
      );
      // The same records that notify when reassigned one at a time.
      if (entity === "lead" || entity === "deal" || entity === "task") {
        if (rows.length === 1) await notifyAssigned(tx, user, ownerId, entity, rows[0]);
        else if (ownerId !== user.id) {
          await notify(tx, ownerId, {
            message: `${user.name} assigned you ${rows.length} ${name}`,
            href: name === "deals" ? "/deals?view=list" : `/${name}`,
          });
        }
      }
      return { message: `Reassigned ${counted(rows.length, name)}.${skipped}` };
    }, LONG);
  });
}

export async function bulkArchive(name: ListName, selection: BulkSelection, archived: boolean) {
  return runAction(async () => {
    const list = listOf(name);
    const { entity } = list;
    const user = await authorize({ [entity]: ["update"] });
    return prisma.$transaction(async (tx) => {
      const rows = await load(tx, user, list, selection);
      await inChunks(rows, (ids) => list.update(tx, ids, { archivedAt: archived ? new Date() : null }));
      const verb = archived ? "archive" : "restore";
      await auditMany(
        tx,
        user,
        `${entity}.${verb}`,
        rows.map((r) => ({ id: r.id, summary: `${verb} ${entity} ${r.label}` })),
      );
      return { message: `${archived ? "Archived" : "Restored"} ${counted(rows.length, name)}` };
    }, LONG);
  });
}

export async function bulkTag(name: "contacts" | "companies", selection: BulkSelection, formData: FormData) {
  return runAction(async () => {
    if (name !== "contacts" && name !== "companies")
      throw new ActionError("Only contacts and companies have tags.");
    const list = listOf(name);
    const { entity } = list;
    const user = await authorize({ [entity]: ["update"] });
    const { add, remove } = parseForm(bulkTagSchema, formData);
    return prisma.$transaction(async (tx) => {
      const rows = await load(tx, user, list, selection);
      for (const { where, create } of tagConnect(add)) {
        await tx.tag.upsert({ where, create, update: {} });
        await inChunks(rows, (ids) =>
          tx.tag.update({ where, data: { [name]: { connect: ids.map((id) => ({ id })) } } }),
        );
      }
      for (const { id: tagId } of await tx.tag.findMany({ where: { name: { in: remove } } })) {
        await inChunks(rows, (ids) =>
          tx.tag.update({
            where: { id: tagId },
            data: { [name]: { disconnect: ids.map((id) => ({ id })) } },
          }),
        );
      }
      const summary = [
        add.length && `added ${add.join(", ")}`,
        remove.length && `removed ${remove.join(", ")}`,
      ]
        .filter(Boolean)
        .join("; ");
      await auditMany(
        tx,
        user,
        `${entity}.tag`,
        rows.map((r) => ({ id: r.id, summary: `Tags of ${entity} ${r.label}: ${summary}` })),
      );
      return { message: `Updated the tags of ${counted(rows.length, name)}` };
    }, LONG);
  });
}
