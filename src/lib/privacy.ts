import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { fullName } from "@/lib/format";
import { prisma } from "@/lib/prisma";

type Tx = Prisma.TransactionClient;
export type PersonKey = { email?: string; contactId?: string; leadId?: string };

/**
 * Every contact and lead that is this person: the one asked for, anything with the same email
 * address, and both sides of any merge.
 */
export async function findPerson(tx: Tx, key: PersonKey) {
  const emails = new Set(key.email ? [key.email.trim().toLowerCase()] : []);
  const contactIds = new Set(key.contactId ? [key.contactId] : []);
  const leadIds = new Set(key.leadId ? [key.leadId] : []);
  for (;;) {
    const before = emails.size + contactIds.size + leadIds.size;
    const [contacts, leads] = await Promise.all([
      tx.contact.findMany({
        where: {
          OR: [
            { id: { in: [...contactIds] } },
            { mergedIntoId: { in: [...contactIds] } },
            { email: { in: [...emails] } },
            { leads: { some: { id: { in: [...leadIds] } } } },
          ],
        },
      }),
      tx.lead.findMany({
        where: {
          OR: [
            { id: { in: [...leadIds] } },
            { contactId: { in: [...contactIds] } },
            { email: { in: [...emails] } },
          ],
        },
      }),
    ]);
    for (const c of contacts) {
      contactIds.add(c.id);
      if (c.mergedIntoId) contactIds.add(c.mergedIntoId);
    }
    for (const l of leads) leadIds.add(l.id);
    for (const { email } of [...contacts, ...leads]) if (email) emails.add(email);
    // Each pass can turn up another address or merge, so go on until one doesn't.
    if (emails.size + contactIds.size + leadIds.size === before) return { contacts, leads };
  }
}

const whose = (person: Awaited<ReturnType<typeof findPerson>>) => {
  const contactId = { in: person.contacts.map((c) => c.id) };
  const leadId = { in: person.leads.map((l) => l.id) };
  return { contactId, leadId, either: { OR: [{ contactId }, { leadId }] } };
};

/** Deals are the company's own records, so erasing keeps them; someone should read them through. */
export const linkedDeals = (tx: Tx, person: Awaited<ReturnType<typeof findPerson>>) =>
  tx.deal.findMany({
    where: { OR: [{ contactId: whose(person).contactId }, { lead: { id: whose(person).leadId } }] },
    select: { id: true, title: true },
    orderBy: { createdAt: "asc" },
  });

export async function exportPerson(key: PersonKey) {
  const person = await findPerson(prisma, key);
  if (!person.contacts.length && !person.leads.length) return null;
  const { contactId, leadId, either } = whose(person);
  const customValues = { select: { value: true, field: { select: { label: true } } } } as const;
  const [contacts, leads, activities, tasks, deals, files] = await Promise.all([
    prisma.contact.findMany({
      where: { id: contactId },
      include: { company: { select: { name: true } }, tags: { select: { name: true } }, customValues },
    }),
    prisma.lead.findMany({ where: { id: leadId }, include: { events: true, customValues } }),
    prisma.activity.findMany({
      where: either,
      orderBy: { occurredAt: "asc" },
      select: { type: true, notes: true, occurredAt: true },
    }),
    prisma.task.findMany({
      where: { contactId },
      select: { title: true, dueDate: true, completedAt: true },
    }),
    linkedDeals(prisma, person),
    prisma.attachment.findMany({ where: { contactId }, select: { name: true, size: true, createdAt: true } }),
  ]);
  const custom = (rows: { value: string; field: { label: string } }[]) =>
    Object.fromEntries(rows.map((r) => [r.field.label, r.value]));
  // Named one by one: ids, owners and scores are about the business, not the person.
  return {
    exportedAt: new Date(),
    contacts: contacts.map((c) => ({
      name: fullName(c),
      email: c.email,
      phone: c.phone,
      jobTitle: c.role,
      company: c.company?.name ?? null,
      tags: c.tags.map((t) => t.name),
      otherDetails: custom(c.customValues),
      consent: { status: c.consent, recordedAt: c.consentAt, note: c.consentNote },
      addedAt: c.createdAt,
    })),
    enquiries: leads.map((l) => ({
      name: fullName(l),
      email: l.email,
      phone: l.phone,
      company: l.companyName,
      jobTitle: l.jobTitle,
      companySize: l.companySize,
      territory: l.territory,
      source: l.source,
      message: l.message,
      status: l.status,
      otherDetails: custom(l.customValues),
      consent: { status: l.consent, recordedAt: l.consentAt, note: l.consentNote },
      receivedAt: l.createdAt,
      engagement: l.events.map((e) => ({ type: e.type, detail: e.detail, at: e.createdAt })),
    })),
    activities,
    tasks,
    deals: deals.map((d) => d.title),
    files,
  };
}

/** Deletes the person's records for good. Returns what was removed, and the deals left to check. */
export async function erasePerson(tx: Tx, key: PersonKey) {
  const person = await findPerson(tx, key);
  const { contactId, leadId, either } = whose(person);
  const ids = [...contactId.in, ...leadId.in];
  const deals = await linkedDeals(tx, person);
  const tasks = await tx.task.findMany({ where: { contactId }, select: { id: true, title: true } });
  await tx.notification.deleteMany({
    where: {
      href: {
        in: [
          ...contactId.in.map((id) => `/contacts/${id}`),
          ...leadId.in.map((id) => `/leads/${id}`),
          ...tasks.map((t) => `/tasks?${new URLSearchParams({ q: t.title })}`),
        ],
      },
    },
  });
  const files = await tx.attachment.findMany({ where: { contactId }, select: { id: true } });
  // The audit log stays, without the names in it.
  await tx.auditLog.updateMany({
    where: { entityId: { in: [...ids, ...tasks.map((t) => t.id), ...files.map((f) => f.id)] } },
    data: { summary: "Erased on request" },
  });
  const activities = await tx.activity.deleteMany({ where: either });
  await tx.task.deleteMany({ where: { contactId } });
  await tx.lead.deleteMany({ where: { id: leadId } });
  await tx.contact.deleteMany({ where: { id: contactId } }); // takes their files along
  return {
    contacts: contactId.in.length,
    leads: leadId.in.length,
    activities: activities.count,
    tasks: tasks.length,
    deals,
  };
}
