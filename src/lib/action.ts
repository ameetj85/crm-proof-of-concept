import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ActionError } from "@/lib/access";
import type { ActionResult } from "@/types/crm";

/**
 * Wraps a mutation: turns validation and permission failures into a result the form can show,
 * and refreshes the UI on success. Unexpected errors (and redirects) still throw.
 */
export async function runAction(fn: () => Promise<Omit<ActionResult, "ok">>): Promise<ActionResult> {
  try {
    const result = await fn();
    revalidatePath("/", "layout");
    return { ok: true, ...result };
  } catch (error) {
    if (error instanceof ActionError) return { ok: false, message: error.message };
    if (error instanceof z.ZodError) {
      return {
        ok: false,
        message: "Please fix the highlighted fields.",
        fieldErrors: z.flattenError(error).fieldErrors,
      };
    }
    throw error;
  }
}

export const parseForm = <T extends z.ZodType>(schema: T, formData: FormData): z.output<T> =>
  schema.parse(Object.fromEntries(formData));
