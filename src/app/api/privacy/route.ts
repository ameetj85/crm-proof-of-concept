import type { NextRequest } from "next/server";
import { can, requireUser } from "@/lib/access";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { exportPerson } from "@/lib/privacy";

/** Everything held about one person, as a file to give them. */
export async function GET(request: NextRequest) {
  const user = await requireUser();
  if (!(await can(user, { privacy: ["export"] }))) return new Response("Not found", { status: 404 });
  const get = (key: string) => request.nextUrl.searchParams.get(key) || undefined;
  const data = await exportPerson({ email: get("email"), contactId: get("contact"), leadId: get("lead") });
  if (!data) return new Response("Not found", { status: 404 });
  await audit(prisma, user, "privacy.export", "person", "Exported one person's data");
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="personal-data.json"',
      "Cache-Control": "no-store",
    },
  });
}
