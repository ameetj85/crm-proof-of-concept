"use server";

import { parseForm, runAction } from "@/lib/action";
import { authorize, resolveOwner } from "@/lib/access";
import { audit } from "@/lib/audit";
import { formatMoney } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { monthFromNow } from "@/lib/reports";
import { targetSchema } from "@/types/crm";

/** The same amount for each of a number of months. Zero takes the target away. */
export async function setTarget(formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ target: ["manage"] });
    const { userId: requested, month, months, amount } = parseForm(targetSchema, formData);
    const userId = await resolveOwner(user, requested);
    const keys = Array.from({ length: months }, (_, i) => monthFromNow(i, month));
    await prisma.$transaction(async (tx) => {
      await tx.salesTarget.deleteMany({ where: { userId, month: { in: keys } } });
      if (amount) await tx.salesTarget.createMany({ data: keys.map((m) => ({ userId, month: m, amount })) });
      const { name } = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      const period = months === 1 ? month : `${month} to ${keys[months - 1]}`;
      await audit(tx, user, "target.set", userId, `Target for ${name}, ${period}: ${formatMoney(amount)}`);
    });
    return { message: amount ? "Target saved" : "Target removed" };
  });
}
