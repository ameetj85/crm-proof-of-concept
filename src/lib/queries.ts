import "server-only";
import type { Option } from "@/components/crm/form";
import { isRep, ownedBy, readableCompany, type CurrentUser } from "@/lib/access";
import { customFields, inputName, optionList, type Entity } from "@/lib/custom-fields";
import { fullName } from "@/lib/format";
import { prisma } from "@/lib/prisma";

export const PAGE_SIZE = 25;

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Reads list filters from the URL. */
export async function listParams(searchParams: SearchParams) {
  const params = await searchParams;
  const get = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
  };
  const page = Math.max(1, Math.trunc(Number(get("page"))) || 1);
  /** Drop-down custom field filters, as cf_<field id>. */
  const custom = Object.fromEntries(
    Object.keys(params)
      .filter((k) => k.startsWith("cf_"))
      .map((k) => [k, get(k)]),
  );
  return { get, custom, page, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE };
}

/** Owners a manager or admin can assign to. Null for reps, who can't reassign. */
export async function ownerOptions(user: CurrentUser): Promise<Option[] | null> {
  if (isRep(user)) return null;
  const users = await prisma.user.findMany({
    where: { NOT: { banned: true } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
  return users.map((u) => ({ value: u.id, label: u.name }));
}

const RESTRICTED = "Current link (no access)";

/**
 * Keeps a record's existing link selectable when it's archived or not visible to the user, so
 * saving the form doesn't silently unlink it.
 */
function keepCurrent(options: Option[], current?: { id: string; label: string | null } | null) {
  if (!current || options.some((o) => o.value === current.id)) return options;
  return [{ value: current.id, label: current.label ?? RESTRICTED }, ...options];
}

export async function companyOptions(user: CurrentUser, currentId?: string | null) {
  const visible = readableCompany(user);
  const [rows, current] = await Promise.all([
    prisma.company.findMany({
      where: { AND: [visible, { archivedAt: null }] },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    currentId ? prisma.company.findFirst({ where: { AND: [{ id: currentId }, visible] } }) : null,
  ]);
  return keepCurrent(
    rows.map((c) => ({ value: c.id, label: c.name })),
    currentId ? { id: currentId, label: current?.name ?? null } : null,
  );
}

export async function contactOptions(user: CurrentUser, currentId?: string | null) {
  const [rows, current] = await Promise.all([
    prisma.contact.findMany({
      where: { archivedAt: null, ...ownedBy(user) },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      select: { id: true, firstName: true, lastName: true },
    }),
    currentId ? prisma.contact.findFirst({ where: { id: currentId, ...ownedBy(user) } }) : null,
  ]);
  return keepCurrent(
    rows.map((c) => ({ value: c.id, label: fullName(c) })),
    currentId ? { id: currentId, label: current ? fullName(current) : null } : null,
  );
}

export type StageOption = Option & { type: string };

export async function stageOptions(): Promise<StageOption[]> {
  const stages = await prisma.pipelineStage.findMany({ orderBy: { position: "asc" } });
  return stages.map((s) => ({ value: s.id, label: s.name, type: s.type }));
}

/** One filter per drop-down custom field. */
export async function customFilters(entity: Entity) {
  return (await customFields(entity))
    .filter((f) => f.type === "select")
    .map((f) => ({
      name: inputName(f),
      label: f.label,
      emptyLabel: `Any ${f.label.toLowerCase()}`,
      options: optionList(f).map((o) => ({ value: o, label: o })),
    }));
}
