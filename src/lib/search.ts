import "server-only";
import type { CurrentUser } from "@/lib/access";
import { companyWhere, contactWhere, dealWhere, leadWhere } from "@/lib/filters";
import { formatMoney, fullName } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { companyOrder, contactOrder, dealOrder, leadOrder } from "@/lib/sort";

export const cleanQuery = (q: string | null) => (q ?? "").trim().slice(0, 200);

type Found = {
  id: string;
  name: string;
  detail: (string | null | undefined)[];
  /** The other fields that were searched, to show why a record matched when its name doesn't. */
  searched: (string | null)[];
};

/**
 * Looks through every kind of record. Uses the lists' own filters, so it finds what the lists would
 * and nothing the user can't see. Shared by the search page and the box in the header.
 */
export async function searchAll(user: CurrentUser, q: string, take: number) {
  if (!q) return [];
  const get = (key: string) => (key === "q" ? q : "");
  const where = {
    lead: leadWhere(user, get, {}),
    contact: contactWhere(user, get, {}),
    company: companyWhere(user, get, {}),
    deal: dealWhere(user, get, {}),
  };
  const company = { select: { name: true } } as const;
  const [leads, contacts, companies, deals, ...totals] = await Promise.all([
    prisma.lead.findMany({ where: where.lead, orderBy: leadOrder(""), take }),
    prisma.contact.findMany({
      where: where.contact,
      orderBy: contactOrder(""),
      take,
      include: { company },
    }),
    prisma.company.findMany({ where: where.company, orderBy: companyOrder(user, ""), take }),
    prisma.deal.findMany({
      where: where.deal,
      orderBy: dealOrder(""),
      take,
      include: { company, stage: true },
    }),
    prisma.lead.count({ where: where.lead }),
    prisma.contact.count({ where: where.contact }),
    prisma.company.count({ where: where.company }),
    prisma.deal.count({ where: where.deal }),
  ]);

  const words = q.toLowerCase().split(/\s+/);
  const group = (title: string, path: string, total: number, rows: Found[]) => ({
    title,
    path,
    total,
    rows: rows.map(({ searched, ...row }) => {
      const missing = words.filter((w) => !row.name.toLowerCase().includes(w));
      const match = searched.find((text) => missing.some((w) => text?.toLowerCase().includes(w)));
      return { ...row, match: match ?? null };
    }),
  });
  return [
    group(
      "Leads",
      "/leads",
      totals[0],
      leads.map((l) => ({
        id: l.id,
        name: fullName(l),
        detail: [l.companyName, l.email ?? l.phone, l.status],
        searched: [l.email, l.companyName, l.phone],
      })),
    ),
    group(
      "Contacts",
      "/contacts",
      totals[1],
      contacts.map((c) => ({
        id: c.id,
        name: fullName(c),
        detail: [c.company?.name, c.email ?? c.phone],
        searched: [c.email, c.phone],
      })),
    ),
    group(
      "Companies",
      "/companies",
      totals[2],
      companies.map((c) => ({
        id: c.id,
        name: c.name,
        detail: [c.domain, c.industry],
        searched: [c.domain, c.industry],
      })),
    ),
    group(
      "Deals",
      "/deals",
      totals[3],
      deals.map((d) => ({
        id: d.id,
        name: d.title,
        detail: [d.company?.name, d.stage.name, formatMoney(d.value)],
        searched: [],
      })),
    ),
  ].filter((g) => g.total > 0);
}
