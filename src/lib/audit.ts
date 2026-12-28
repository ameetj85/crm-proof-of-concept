import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { CurrentUser } from "@/lib/access";

/** One entry per record, for changes to many at once. */
export function auditMany(
  tx: Prisma.TransactionClient,
  user: CurrentUser,
  action: string,
  entries: { id: string; summary: string }[],
) {
  return tx.auditLog.createMany({
    data: entries.map(({ id, summary }) => ({
      actorId: user.id,
      actorName: user.name,
      action,
      entityType: action.split(".")[0],
      entityId: id,
      summary,
    })),
  });
}

/** Pass the transaction client so the entry commits or rolls back with the change. */
export function audit(
  tx: Prisma.TransactionClient,
  user: CurrentUser,
  action: string,
  entityId: string,
  summary: string,
) {
  return tx.auditLog.create({
    data: {
      actorId: user.id,
      actorName: user.name,
      action,
      entityType: action.split(".")[0],
      entityId,
      summary,
    },
  });
}
