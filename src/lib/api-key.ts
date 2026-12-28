import "server-only";
import { prisma } from "@/lib/prisma";
import { hashToken } from "@/lib/tokens";

/** The active key from an `Authorization: Bearer …` header, or null. */
export async function verifyApiKey(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return null;
  const key = await prisma.apiKey.findFirst({ where: { keyHash: hashToken(token), revokedAt: null } });
  if (key) await prisma.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } });
  return key;
}
