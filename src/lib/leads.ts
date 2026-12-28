import type { Prisma } from "@/generated/prisma/client";
import { notify } from "@/lib/notify";
import { prisma } from "@/lib/prisma";
import { scoreBreakdown, type ScoreInput } from "@/lib/scoring";
import type { CaptureInput } from "@/types/crm";

type Tx = Prisma.TransactionClient;

export async function scoreInput(tx: Tx, leadId: string): Promise<ScoreInput> {
  const [lead, events, activities] = await Promise.all([
    tx.lead.findUniqueOrThrow({ where: { id: leadId }, select: { companySize: true } }),
    tx.leadEvent.groupBy({ by: ["type"], where: { leadId }, _count: true }),
    tx.activity.groupBy({ by: ["type"], where: { leadId, archivedAt: null }, _count: true }),
  ]);
  const counts = (rows: { type: string; _count: number }[]) =>
    Object.fromEntries(rows.map((r) => [r.type, r._count]));
  return { companySize: lead.companySize, events: counts(events), activities: counts(activities) };
}

/** Call after anything that affects a lead's score. Stored so lists can sort by it. */
export async function refreshScore(tx: Tx, leadId: string) {
  const score = scoreBreakdown(await scoreInput(tx, leadId)).reduce((sum, r) => sum + r.points, 0);
  await tx.lead.update({ where: { id: leadId }, data: { score } });
}

/** First matching routing rule with an active owner, else the longest-standing admin. */
async function routeLead(tx: Tx, lead: { territory: string | null; source: string }) {
  const active = { NOT: { banned: true } };
  const rules = await tx.routingRule.findMany({
    where: { owner: active },
    orderBy: { position: "asc" },
  });
  const rule = rules.find((r) => {
    const value = r.field === "territory" ? lead.territory : lead.source;
    return value?.trim().toLowerCase() === r.value;
  });
  if (rule) return rule.ownerId;
  const admin = await tx.user.findFirst({
    where: { role: "admin", ...active },
    orderBy: { createdAt: "asc" },
  });
  if (!admin) throw new Error("Can't route a lead: there is no active admin");
  return admin.id;
}

/** Inbound lead. A repeat submission counts as engagement on the open lead, not a new one. */
export function captureLead({ message, consent, ...input }: CaptureInput, source: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.lead.findFirst({
      where: { email: input.email, archivedAt: null, convertedAt: null },
    });
    const data = { ...input, source: input.source ?? source };
    const lead =
      existing ?? (await tx.lead.create({ data: { ...data, message, ownerId: await routeLead(tx, data) } }));
    await tx.leadEvent.create({
      data: { leadId: lead.id, type: "form_submission", detail: message },
    });
    if (consent) {
      await tx.lead.update({
        where: { id: lead.id },
        data: { consent: "given", consentAt: new Date(), consentNote: `Ticked the box on: ${data.source}` },
      });
    }
    await refreshScore(tx, lead.id);
    if (!existing) {
      await notify(tx, lead.ownerId, {
        message: `New lead from ${data.source}: ${lead.firstName} ${lead.lastName}`,
        href: `/leads/${lead.id}`,
      });
      await tx.auditLog.create({
        data: {
          actorName: source,
          action: "lead.capture",
          entityType: "lead",
          entityId: lead.id,
          summary: `Captured lead ${lead.firstName} ${lead.lastName} from ${data.source}`,
        },
      });
    }
    return { id: lead.id, created: !existing };
  });
}
