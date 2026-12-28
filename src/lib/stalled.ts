import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { startOfTodayUtc } from "@/lib/format";

export const STALLED_DAYS = 14;

/**
 * Open deals that need a push: past their expected close date, or with nothing logged on them or
 * their contact, and no stage change, for a while. Spread together with ownedBy().
 */
export function stalledWhere(): Prisma.DealWhereInput {
  const today = startOfTodayUtc();
  const since = new Date(today.getTime() - STALLED_DAYS * 86_400_000);
  const recent = { none: { archivedAt: null, occurredAt: { gte: since } } };
  return {
    archivedAt: null,
    stage: { type: "open" },
    OR: [
      { closeDate: { lt: today } },
      {
        createdAt: { lt: since },
        activities: recent,
        stageEvents: { none: { enteredAt: { gte: since } } },
        OR: [{ contactId: null }, { contact: { activities: recent } }],
      },
    ],
  };
}

/** For a deal that stalledWhere() matched. */
export const stalledReason = (deal: { closeDate: Date | null }) =>
  deal.closeDate && deal.closeDate < startOfTodayUtc()
    ? "Past its close date"
    : `Quiet for ${STALLED_DAYS} days`;
