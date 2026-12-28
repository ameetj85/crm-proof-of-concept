"use server";

import { parseForm, runAction } from "@/lib/action";
import { ActionError, authorize, ownedBy } from "@/lib/access";
import { audit } from "@/lib/audit";
import { fullName } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { erasePerson } from "@/lib/privacy";
import { consentSchema } from "@/types/crm";

export async function setConsent(entity: "contact" | "lead", id: string, formData: FormData) {
  return runAction(async () => {
    if (entity !== "contact" && entity !== "lead") throw new ActionError("Unknown record.");
    const user = await authorize({ [entity]: ["update"] });
    const input = parseForm(consentSchema, formData);
    const data = { ...input, consentAt: input.consent === "unknown" ? null : new Date() };
    const where = { id: String(id), ...ownedBy(user) };
    await prisma.$transaction(async (tx) => {
      const found =
        entity === "contact" ? await tx.contact.findFirst({ where }) : await tx.lead.findFirst({ where });
      if (!found) throw new ActionError("Record not found.");
      if (entity === "contact") await tx.contact.update({ where, data });
      else await tx.lead.update({ where, data });
      await audit(tx, user, `${entity}.consent`, found.id, `Consent of ${fullName(found)}: ${input.consent}`);
    });
    return { message: "Consent recorded" };
  });
}

export async function erase(key: { email?: string; contactId?: string; leadId?: string }) {
  return runAction(async () => {
    const user = await authorize({ privacy: ["erase"] });
    const text = (value?: string) => (value ? String(value) : undefined);
    const result = await prisma.$transaction(
      async (tx) => {
        const done = await erasePerson(tx, {
          email: text(key.email),
          contactId: text(key.contactId),
          leadId: text(key.leadId),
        });
        if (!done.contacts && !done.leads) throw new ActionError("Nobody was found.");
        const { contacts, leads, activities, tasks } = done;
        // No name here: this entry outlives the person's data.
        await audit(
          tx,
          user,
          "privacy.erase",
          "person",
          `Erased a person: ${contacts} contact(s), ${leads} lead(s), ${activities} activities, ${tasks} task(s)`,
        );
        return done;
      },
      { timeout: 30_000 },
    );
    return {
      message:
        `Erased. ${result.deals.length ? "Check the deals you were shown for anything else about them" : ""}`.trim(),
      redirectTo: "/admin/privacy",
    };
  });
}
