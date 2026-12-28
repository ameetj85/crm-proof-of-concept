import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { isRep, ownedBy, type CurrentUser } from "@/lib/access";
import { fullName } from "@/lib/format";
import { phoneKey } from "@/lib/phone";
import { prisma } from "@/lib/prisma";
import type { ActionResult } from "@/types/crm";

type Reachable = { email: string | null; phone: string | null };

export function matching({ email, phone }: Reachable): Prisma.ContactWhereInput | null {
  const key = phoneKey(phone);
  const or = [...(email ? [{ email }] : []), ...(key ? [{ phoneKey: key }] : [])];
  return or.length ? { archivedAt: null, OR: or } : null;
}

/**
 * A warning if the contact already exists, unless the user has confirmed this exact match.
 * Reps learn that another rep has the contact, but not who it is.
 */
export async function duplicateWarning(
  user: CurrentUser,
  input: Reachable,
  confirmed: FormDataEntryValue | null,
): Promise<ActionResult["confirm"]> {
  const where = matching(input);
  const key = `${input.email ?? ""}|${phoneKey(input.phone) ?? ""}`;
  if (!where || confirmed === key) return undefined;
  const matches = await prisma.contact.findMany({ where, take: 5 });
  if (!matches.length) return undefined;
  const visible = matches.filter((c) => !isRep(user) || c.ownerId === user.id);
  return {
    key,
    message: visible.length
      ? "A contact with this email or phone already exists."
      : "Another rep already has a contact with this email or phone. Check with your manager before adding it.",
    links: visible.map((c) => ({ href: `/contacts/${c.id}`, label: fullName(c) })),
  };
}

/** Groups of active contacts sharing an email or phone, within what the user can see. */
export async function duplicateGroups(user: CurrentUser) {
  const contacts = await prisma.contact.findMany({
    where: {
      archivedAt: null,
      OR: [{ email: { not: null } }, { phoneKey: { not: null } }],
      ...ownedBy(user),
    },
    orderBy: { createdAt: "asc" },
    include: { company: { select: { name: true } }, owner: { select: { name: true } } },
  });
  const byKey = new Map<string, typeof contacts>();
  for (const c of contacts) {
    for (const key of [c.email, c.phoneKey]) {
      if (key) byKey.set(key, [...(byKey.get(key) ?? []), c]);
    }
  }
  // Two contacts sharing both email and phone would otherwise be listed twice.
  const seen = new Set<string>();
  return [...byKey.values()].filter((group) => {
    const id = group.map((c) => c.id).join();
    if (group.length < 2 || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}
