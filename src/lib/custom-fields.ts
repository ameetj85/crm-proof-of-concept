import "server-only";
import { z } from "zod";
import type { CustomField, Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { FIELD_ENTITIES } from "@/types/crm";

export type Entity = (typeof FIELD_ENTITIES)[number];
export type CustomValues = Map<string, string>;

export const customFields = (entity: Entity) =>
  prisma.customField.findMany({ where: { entity }, orderBy: { position: "asc" } });

export const inputName = (field: { id: string }) => `cf_${field.id}`;
export const optionList = (field: { options: string }) => field.options.split(",").filter(Boolean);

function valueSchema(field: CustomField) {
  if (field.type === "number") return z.string().refine((v) => Number.isFinite(Number(v)), "Enter a number");
  if (field.type === "date") return z.iso.date("Enter a valid date");
  if (field.type === "select") return z.enum(optionList(field), "Choose one of the options");
  return z.string().max(500, "Too long");
}

/** Validates the submitted custom values; errors are keyed by input name like any other field. */
export function parseCustom(
  fields: CustomField[],
  read: (field: CustomField) => unknown,
  current: CustomValues = new Map(),
): CustomValues {
  const values: CustomValues = new Map();
  const issues: z.core.$ZodIssue[] = [];
  for (const field of fields) {
    const raw = String(read(field) ?? "").trim();
    // An option that has since been removed may stay on records that already use it.
    if (!raw || raw === current.get(field.id)) {
      values.set(field.id, raw);
      continue;
    }
    const parsed = valueSchema(field).safeParse(raw);
    if (parsed.success) values.set(field.id, raw);
    else
      issues.push({
        code: "custom",
        path: [inputName(field)],
        message: parsed.error.issues[0].message,
        input: raw,
      });
  }
  if (issues.length) throw new z.ZodError(issues);
  return values;
}

export async function saveCustom(
  tx: Prisma.TransactionClient,
  entity: Entity,
  recordId: string,
  values: CustomValues,
) {
  const owner = entity === "contact" ? { contactId: recordId } : { companyId: recordId };
  await tx.customFieldValue.deleteMany({ where: { ...owner, fieldId: { in: [...values.keys()] } } });
  const data = [...values].filter(([, v]) => v).map(([fieldId, value]) => ({ fieldId, value, ...owner }));
  if (data.length) await tx.customFieldValue.createMany({ data });
}

export const toCustomValues = (rows: { fieldId: string; value: string }[]): CustomValues =>
  new Map(rows.map((r) => [r.fieldId, r.value]));
