import { z } from "zod";
import { verifyApiKey } from "@/lib/api-key";
import { refreshScore } from "@/lib/leads";
import { prisma } from "@/lib/prisma";
import { leadEventSchema } from "@/types/crm";

/** Webhook: engagement such as email opens, reported by your email or marketing tool. */
export async function POST(request: Request) {
  if (!(await verifyApiKey(request))) {
    return Response.json({ error: "Invalid API key" }, { status: 401 });
  }
  const input = leadEventSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) {
    return Response.json({ error: "Invalid event", details: z.flattenError(input.error) }, { status: 400 });
  }
  const { email, type, detail } = input.data;
  const lead = await prisma.lead.findFirst({ where: { email, archivedAt: null, convertedAt: null } });
  if (!lead) return Response.json({ error: "No open lead with that email" }, { status: 404 });
  await prisma.$transaction(async (tx) => {
    await tx.leadEvent.create({ data: { leadId: lead.id, type, detail } });
    await refreshScore(tx, lead.id);
  });
  return Response.json({ id: lead.id }, { status: 201 });
}
