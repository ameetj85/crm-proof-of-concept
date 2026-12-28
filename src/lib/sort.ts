import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { isRep, type CurrentUser } from "@/lib/access";

/**
 * Turns `sort` from the URL ("name", or "-name" for descending) into an order. Shared by the list
 * pages and the CSV export. Anything not listed here falls back to the list's default.
 */
type Dir = "asc" | "desc";
type Columns<T> = Record<string, (dir: Dir) => T[]>;

export const DEFAULT_SORT = {
  leads: "-score",
  contacts: "name",
  companies: "name",
  deals: "-updated",
  tasks: "due",
} as const;

const blanksLast = (sort: Dir) => ({ sort, nulls: "last" as const });

function order<T>(columns: Columns<T>, sort: string, fallback: string): T[] {
  const column = (s: string) => s.replace(/^-/, "");
  const chosen = Object.hasOwn(columns, column(sort)) ? sort : fallback;
  // The id settles ties, so a record can't show up on two pages.
  return [...columns[column(chosen)](chosen.startsWith("-") ? "desc" : "asc"), { id: "asc" } as T];
}

export const leadOrder = (sort: string) =>
  order<Prisma.LeadOrderByWithRelationInput>(
    {
      score: (d) => [{ score: d }, { createdAt: "desc" }],
      name: (d) => [{ firstName: d }, { lastName: d }],
      company: (d) => [{ companyName: blanksLast(d) }],
      status: (d) => [{ status: d }],
      source: (d) => [{ source: d }],
      territory: (d) => [{ territory: blanksLast(d) }],
      owner: (d) => [{ owner: { name: d } }],
    },
    sort,
    DEFAULT_SORT.leads,
  );

export const contactOrder = (sort: string) =>
  order<Prisma.ContactOrderByWithRelationInput>(
    {
      name: (d) => [{ firstName: d }, { lastName: d }],
      company: (d) => [{ company: { name: d } }],
      email: (d) => [{ email: blanksLast(d) }],
      phone: (d) => [{ phone: blanksLast(d) }],
      owner: (d) => [{ owner: { name: d } }],
    },
    sort,
    DEFAULT_SORT.contacts,
  );

/** Reps can't sort by owner: the order would give away who owns the companies they only see in part. */
export const companyOrder = (user: CurrentUser, sort: string) =>
  order<Prisma.CompanyOrderByWithRelationInput>(
    {
      name: (d) => [{ name: d }],
      domain: (d) => [{ domain: blanksLast(d) }],
      industry: (d) => [{ industry: blanksLast(d) }],
      ...(isRep(user) ? {} : { owner: (d: Dir) => [{ owner: { name: d } }] }),
    },
    sort,
    DEFAULT_SORT.companies,
  );

export const dealOrder = (sort: string) =>
  order<Prisma.DealOrderByWithRelationInput>(
    {
      updated: (d) => [{ updatedAt: d }],
      title: (d) => [{ title: d }],
      company: (d) => [{ company: { name: d } }],
      stage: (d) => [{ stage: { position: d } }],
      close: (d) => [{ closeDate: blanksLast(d) }],
      owner: (d) => [{ owner: { name: d } }],
      value: (d) => [{ value: d }],
    },
    sort,
    DEFAULT_SORT.deals,
  );

export const taskOrder = (sort: string) =>
  order<Prisma.TaskOrderByWithRelationInput>(
    {
      due: (d) => [{ completedAt: "asc" }, { dueDate: blanksLast(d) }],
      created: (d) => [{ createdAt: d }],
      title: (d) => [{ title: d }],
    },
    sort,
    DEFAULT_SORT.tasks,
  );
