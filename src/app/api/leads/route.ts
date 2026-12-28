import { z } from "zod";
import { verifyApiKey } from "@/lib/api-key";
import { captureLead } from "@/lib/leads";
import { captureSchema } from "@/types/crm";

/** Webhook: creates a lead, or records another submission on the open lead with that email. */
export async function POST(request: Request) {
  const key = await verifyApiKey(request);
  if (!key) return Response.json({ error: "Invalid API key" }, { status: 401 });
  const input = captureSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) {
    return Response.json({ error: "Invalid lead", details: z.flattenError(input.error) }, { status: 400 });
  }
  const { id, created } = await captureLead(input.data, key.name);
  return Response.json({ id, created }, { status: created ? 201 : 200 });
}
