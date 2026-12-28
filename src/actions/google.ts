"use server";

import { revalidatePath } from "next/cache";
import { runAction } from "@/lib/action";
import { ActionError, requireUser } from "@/lib/access";
import { audit } from "@/lib/audit";
import { disconnectGoogle, GoogleError, syncGoogle } from "@/lib/google";
import { prisma } from "@/lib/prisma";

export async function syncMyGoogle() {
  return runAction(async () => {
    const user = await requireUser();
    try {
      const logged = await syncGoogle(user.id);
      return { message: `Synced. ${logged} new ${logged === 1 ? "entry" : "entries"}` };
    } catch (error) {
      if (!(error instanceof GoogleError)) throw error;
      revalidatePath("/account"); // the section now shows the problem
      throw new ActionError(error.message);
    }
  });
}

export async function disconnectMyGoogle() {
  return runAction(async () => {
    const user = await requireUser();
    await disconnectGoogle(user.id);
    await audit(prisma, user, "google.disconnect", user.id, `${user.name} disconnected Google`);
    return { message: "Google disconnected" };
  });
}
