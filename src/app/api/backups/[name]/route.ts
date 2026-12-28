import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { can, requireUser } from "@/lib/access";
import { audit } from "@/lib/audit";
import { findBackup } from "@/lib/backup";
import { prisma } from "@/lib/prisma";

export async function GET(_request: Request, { params }: RouteContext<"/api/backups/[name]">) {
  const user = await requireUser();
  const { name } = await params;
  const backup = (await can(user, { backup: ["manage"] })) && findBackup(name);
  if (!backup) return new Response("Not found", { status: 404 });
  await audit(prisma, user, "backup.download", backup.name, `Downloaded ${backup.name}`);
  return new Response(Readable.toWeb(createReadStream(backup.file)) as ReadableStream, {
    headers: {
      "Content-Type": "application/vnd.sqlite3",
      "Content-Length": String(backup.size),
      "Content-Disposition": `attachment; filename="${backup.name}"`,
      "Cache-Control": "no-store",
    },
  });
}
