import type { Prisma } from "@/generated/prisma/client";

// No "server-only" here: lib/leads.ts imports this, and the npm scripts import that.

type Tx = Prisma.TransactionClient;

const PAGE = {
  lead: (id: string) => `/leads/${id}`,
  deal: (id: string) => `/deals/${id}`,
  onboarding: (id: string) => `/onboarding/${id}`,
  task: (_id: string, title: string) => `/tasks?${new URLSearchParams({ q: title })}`,
};

export const notify = (tx: Tx, userId: string, data: { message: string; href: string }) =>
  tx.notification.create({ data: { ...data, userId } });

/** Call whenever a record gets a new owner. Does nothing when people assign things to themselves. */
export async function notifyAssigned(
  tx: Tx,
  actor: { id: string; name: string },
  ownerId: string,
  kind: keyof typeof PAGE,
  record: { id: string; label: string },
) {
  if (ownerId === actor.id) return;
  await notify(tx, ownerId, {
    message: `${actor.name} assigned you the ${kind} "${record.label}"`,
    href: PAGE[kind](record.id, record.label),
  });
}
