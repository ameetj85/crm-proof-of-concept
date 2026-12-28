"use server";

import { runAction } from "@/lib/action";
import { ActionError, authorize } from "@/lib/access";
import { attachmentAccess } from "@/lib/attachments";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";

// Uploading is in app/api/attachments/route.ts.

export async function setAttachmentArchived(id: string, archived: boolean) {
  return runAction(async () => {
    const user = await authorize({ attachment: ["update"] });
    const file = await prisma.attachment.findFirst({
      where: { AND: [{ id: String(id) }, attachmentAccess(user)] },
    });
    if (!file) throw new ActionError("File not found.");
    const verb = archived ? "archive" : "restore";
    await prisma.$transaction(async (tx) => {
      await tx.attachment.update({
        where: { id: file.id },
        data: { archivedAt: archived ? new Date() : null },
      });
      await audit(tx, user, `attachment.${verb}`, file.id, `${verb} ${file.name}`);
    });
    return { message: archived ? "File archived" : "File restored" };
  });
}

export async function deleteAttachment(id: string) {
  return runAction(async () => {
    const user = await authorize({ attachment: ["delete"] });
    const file = await prisma.attachment.findFirst({
      where: { AND: [{ id: String(id) }, attachmentAccess(user)] },
    });
    if (!file) throw new ActionError("File not found.");
    await prisma.$transaction(async (tx) => {
      await tx.attachment.delete({ where: { id: file.id } });
      await audit(tx, user, "attachment.delete", file.id, `Deleted ${file.name}`);
    });
    return { message: "File deleted" };
  });
}
