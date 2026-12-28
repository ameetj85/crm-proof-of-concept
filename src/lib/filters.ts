import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { stalledWhere } from "@/lib/stalled";
import { isRep, ownedBy, readableCompany, type CurrentUser } from "@/lib/access";

/**
 * Turns list filters from the URL into a scoped query. The list pages and the CSV export share
 * these, so an export always contains exactly what the filtered list shows.
 */
type Get = (key: string) => string;

const words = (q: string) => q.split(/\s+/).filter(Boolean);
const archivedAt = (get: Get) => ({ archivedAt: get("archived") ? { not: null } : null });

/** cf_<field id>=value, for drop-down custom fields. */
const custom = (params: Record<string, string>) =>
  Object.entries(params)
    .filter(([key, value]) => key.startsWith("cf_") && value)
    .map(([key, value]) => ({ customValues: { some: { fieldId: key.slice(3), value } } }));

export function contactWhere(user: CurrentUser, get: Get, params: Record<string, string>) {
  return {
    AND: [
      ...words(get("q")).map((w) => ({
        OR: [
          { firstName: { contains: w } },
          { lastName: { contains: w } },
          { email: { contains: w } },
          { phone: { contains: w } },
        ],
      })),
      archivedAt(get),
      get("tag") ? { tags: { some: { name: get("tag") } } } : {},
      get("company") ? { companyId: get("company") } : {},
      get("owner") ? { ownerId: get("owner") } : {},
      ...custom(params),
      ownedBy(user),
    ],
  } satisfies Prisma.ContactWhereInput;
}

export function companyWhere(user: CurrentUser, get: Get, params: Record<string, string>) {
  const q = get("q");
  const hidden = [...(get("tag") ? [{ tags: { some: { name: get("tag") } } }] : []), ...custom(params)];
  return {
    AND: [
      readableCompany(user),
      archivedAt(get),
      q
        ? { OR: [{ name: { contains: q } }, { domain: { contains: q } }, { industry: { contains: q } }] }
        : {},
      ...hidden,
      // Tags and custom fields aren't part of the read-only basics, so reps only filter their own by them.
      hidden.length ? ownedBy(user) : {},
      get("owner") && !isRep(user) ? { ownerId: get("owner") } : {},
    ],
  } satisfies Prisma.CompanyWhereInput;
}

export function dealWhere(user: CurrentUser, get: Get, params: Record<string, string>) {
  return {
    AND: [
      get("q") ? { title: { contains: get("q") } } : {},
      get("owner") ? { ownerId: get("owner") } : {},
      get("stage") ? { stageId: get("stage") } : {},
      get("stalled") ? stalledWhere() : {},
      ...custom(params),
      archivedAt(get),
      ownedBy(user),
    ],
  } satisfies Prisma.DealWhereInput;
}

export function taskWhere(user: CurrentUser, get: Get) {
  const status = get("status");
  return {
    AND: [
      get("q") ? { title: { contains: get("q") } } : {},
      status === "archived" ? {} : { completedAt: status === "done" ? { not: null } : null },
      { archivedAt: status === "archived" ? { not: null } : null },
      get("owner") ? { ownerId: get("owner") } : {},
      ownedBy(user),
    ],
  } satisfies Prisma.TaskWhereInput;
}

export function leadWhere(user: CurrentUser, get: Get, params: Record<string, string>) {
  return {
    AND: [
      ...words(get("q")).map((w) => ({
        OR: [
          { firstName: { contains: w } },
          { lastName: { contains: w } },
          { email: { contains: w } },
          { companyName: { contains: w } },
          { phone: { contains: w } },
        ],
      })),
      // Converted leads live on as contacts and deals, so they're hidden unless asked for.
      get("status") ? { status: get("status") } : { status: { not: "converted" } },
      get("source") ? { source: get("source") } : {},
      ...custom(params),
      get("owner") ? { ownerId: get("owner") } : {},
      archivedAt(get),
      ownedBy(user),
    ],
  } satisfies Prisma.LeadWhereInput;
}
