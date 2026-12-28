import { requireUser } from "@/lib/access";
import { attachmentAccess } from "@/lib/attachments";
import { prisma } from "@/lib/prisma";

/** Always a download: a file someone uploaded must never run as a page of this site. */
export async function GET(_request: Request, { params }: RouteContext<"/api/attachments/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const file = await prisma.attachment.findFirst({
    where: { AND: [{ id }, attachmentAccess(user)] },
    include: { data: true },
  });
  if (!file?.data) return new Response("Not found", { status: 404 });
  const ascii = file.name.replace(/[^\x20-\x7e]|["\\%]/g, "_");
  return new Response(new Uint8Array(file.data.bytes), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
