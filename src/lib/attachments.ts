import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { isRep, type CurrentUser } from "@/lib/access";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export type AttachmentTarget = { contactId: string } | { companyId: string } | { dealId: string };

/**
 * Files belong to whoever owns the record they're on. A company a rep can only read in part keeps
 * its files private.
 */
export const attachmentAccess = (user: CurrentUser): Prisma.AttachmentWhereInput =>
  isRep(user)
    ? {
        OR: [
          { contact: { ownerId: user.id } },
          { company: { ownerId: user.id } },
          { deal: { ownerId: user.id } },
        ],
      }
    : {};
