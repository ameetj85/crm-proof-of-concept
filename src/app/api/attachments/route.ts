import { ActionError, can, ownedBy, requireUser, type CurrentUser } from "@/lib/access";
import { runAction } from "@/lib/action";
import { MAX_FILE_BYTES } from "@/lib/attachments";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";

const TOO_BIG = `Files can be up to ${MAX_FILE_BYTES / 1024 / 1024} MB.`;

/** The record a file is being added to, if the user may change it. */
async function findTarget(user: CurrentUser, form: FormData) {
  const get = (key: string) => String(form.get(key) ?? "");
  const [contactId, companyId, dealId] = [get("contactId"), get("companyId"), get("dealId")];
  const where = (id: string) => ({ id, ...ownedBy(user) });
  if (contactId && (await prisma.contact.count({ where: where(contactId) }))) return { contactId };
  if (companyId && (await prisma.company.count({ where: where(companyId) }))) return { companyId };
  if (dealId && (await prisma.deal.count({ where: where(dealId) }))) return { dealId };
  throw new ActionError("Record not found.");
}

/** A route, not a Server Action, because those share one small upload limit with the public form. */
export async function POST(request: Request) {
  const user = await requireUser();
  const result = await runAction(async () => {
    // Server Actions check this themselves; a route has to do it.
    if (new URL(request.headers.get("origin") ?? "http://none").host !== request.headers.get("host")) {
      throw new ActionError("Upload files from the app.");
    }
    if (!(await can(user, { attachment: ["create"] }))) {
      throw new ActionError("You don't have permission to do that.");
    }
    // Refused before reading it. The allowance is for the form around the file.
    const length = Number(request.headers.get("content-length"));
    if (!length || length > MAX_FILE_BYTES + 100_000) throw new ActionError(TOO_BIG);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) throw new ActionError("Choose a file.");
    if (file.size > MAX_FILE_BYTES) throw new ActionError(TOO_BIG);
    const target = await findTarget(user, form);
    const name = file.name.replace(/[\x00-\x1f\x7f/\\]/g, "_").slice(-200) || "file";
    const bytes = new Uint8Array(await file.arrayBuffer());
    await prisma.$transaction(async (tx) => {
      const { id } = await tx.attachment.create({
        data: { ...target, name, size: file.size, uploadedBy: user.name, data: { create: { bytes } } },
      });
      await audit(tx, user, "attachment.create", id, `Uploaded ${name}`);
    });
    return { message: "File uploaded" };
  });
  return Response.json(result);
}
