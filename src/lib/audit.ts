import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { CurrentUser } from "@/lib/access";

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
