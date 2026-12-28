"use server";

import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import path from "node:path";
import { runAction } from "@/lib/action";
import { ActionError, authorize } from "@/lib/access";
import { audit } from "@/lib/audit";
import { auth } from "@/lib/auth";
import { backupDatabase, checkBackup, findBackup, hasActiveAdmin, restoreDatabase } from "@/lib/backup";
import { prisma } from "@/lib/prisma";
import { allowRequest } from "@/lib/rate-limit";

export async function createBackup() {
  return runAction(async () => {
    const user = await authorize({ backup: ["manage"] });
    let name: string;
    try {
      name = path.basename(await backupDatabase());
    } catch (error) {
      console.error("Backup failed:", error);
      throw new ActionError("The backup failed. Check that the backup folder exists and has free space.");
    }
    await audit(prisma, user, "backup.create", name, `Backed up the database to ${name}`);
    return { message: "Backup created" };
  });
}

/** Asks for the password again, because this replaces everyone's data. */
export async function restoreBackup(name: string, formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ backup: ["manage"] });
    if (!allowRequest(`restore:${user.id}`)) throw new ActionError("Too many tries. Wait ten minutes.");
    try {
      const password = String(formData.get("password") ?? "");
      await auth.api.verifyPassword({ body: { password }, headers: await headers() });
    } catch (error) {
      if (error instanceof APIError) throw new ActionError("That password isn't right.");
      throw error;
    }

    const backup = findBackup(String(name));
    if (!backup) throw new ActionError("That backup no longer exists.");
    if (checkBackup(backup.file) !== "ready") throw new ActionError("This backup can't be restored here.");
    if (!hasActiveAdmin(backup.file, user.id)) {
      throw new ActionError(
        "You weren't an admin when this backup was made, so restoring it would lock you out.",
      );
    }
    try {
      await restoreDatabase(backup.file, user);
    } catch (error) {
      console.error("Restore failed:", error);
      throw new ActionError("The restore failed and your data wasn't changed. Try again in a moment.");
    }
    return { message: "Backup restored. Sign in again.", redirectTo: "/login" };
  });
}
