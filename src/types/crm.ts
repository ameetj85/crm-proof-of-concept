import { z } from "zod";

export const ACTIVITY_TYPES = ["note", "call", "email", "meeting"] as const;
export const TASK_PRIORITIES = ["low", "medium", "high"] as const;
export const LOST_REASONS = [
  "Price",
  "Chose a competitor",
  "No budget",
  "Bad timing",
  "No response",
  "Missing feature",
  "Other",
] as const;
export const CONSENT = ["unknown", "given", "withdrawn"] as const;
export const QUOTE_STATUSES = ["draft", "sent", "accepted", "declined"] as const;
export const STAGE_TYPES = ["open", "won", "lost"] as const;

export const LEAD_STATUSES = ["new", "working", "qualified", "unqualified"] as const;
export const LEAD_EVENTS = ["form_submission", "email_open", "email_click"] as const;
export const ROUTING_FIELDS = ["territory", "source"] as const;
export const FIELD_ENTITIES = ["contact", "company", "deal", "lead"] as const;
export const FIELD_TYPES = ["text", "number", "date", "select"] as const;
export const PLAYBOOK_KINDS = ["checklist", "template"] as const;
export const ONBOARDING_PHASES = ["kickoff", "implementation", "live"] as const;

/** The record lists that share sorting, saved filters and bulk actions. */
export const LISTS = ["leads", "contacts", "companies", "deals", "tasks"] as const;
export type ListName = (typeof LISTS)[number];

const required = (label: string, max = 200) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long`);

/** Blank form fields become null. */
const optional = (max = 200) =>
  z
    .string()
    .trim()
    .max(max, "Too long")
    .optional()
    .transform((v) => v || null);

const optionalDate = z
  .union([z.literal(""), z.iso.date("Enter a valid date")])
  .optional()
  .transform((v) => (v ? new Date(`${v}T00:00:00.000Z`) : null));

const tags = z
  .string()
  .max(500, "Too many tags")
  .optional()
  .transform((v) => [
    ...new Set(
      (v ?? "")
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
    ),
  ]);

const optionalEmail = z
  .union([z.literal(""), z.email("Enter a valid email")])
  .optional()
  .transform((v) => v?.toLowerCase() || null);

const optionalCount = z
  .union([
    z.literal("").transform(() => null),
    z.coerce.number("Enter a number").int().min(1).max(10_000_000),
  ])
  .nullish()
  .transform((v) => v ?? null);

export const companySchema = z.object({
  name: required("Name"),
  domain: optional(),
  industry: optional(),
  tags,
  ownerId: optional(),
});

export const contactSchema = z.object({
  firstName: required("First name"),
  lastName: required("Last name"),
  email: optionalEmail,
  phone: optional(50),
  role: optional(),
  companyId: optional(),
  tags,
  ownerId: optional(),
});

/** Which reason is needed, and when, is decided by lostFields() in actions/deals.ts. */
export const lostSchema = z.object({
  lostReason: z
    .enum(["", ...LOST_REASONS], "Choose a reason")
    .optional()
    .transform((v) => v || null),
  lostNote: optional(500),
});

export const dealSchema = z.object({
  ...lostSchema.shape,
  title: required("Title"),
  value: z.coerce
    .number("Enter a number")
    .int("Use whole dollars")
    .min(0, "Value can't be negative")
    .max(2_000_000_000, "Value is too large"),
  stageId: required("Stage"),
  closeDate: optionalDate,
  contactId: optional(),
  companyId: optional(),
  ownerId: optional(),
});

export const activitySchema = z.object({
  type: z.enum(ACTIVITY_TYPES),
  notes: required("Notes", 5000),
  occurredAt: z.iso.datetime("Enter a valid date and time").transform((v) => new Date(v)),
});

export const bulkOwnerSchema = z.object({ ownerId: required("New owner") });

export const bulkTagSchema = z
  .object({ add: tags, remove: tags })
  .refine((t) => t.add.length + t.remove.length, { path: ["add"], message: "Enter at least one tag" })
  .refine((t) => !t.add.some((tag) => t.remove.includes(tag)), {
    path: ["remove"],
    message: "A tag can't be both added and removed",
  });

/** Either the ticked rows, or everything the list's filters match. */
export const bulkSelectionSchema = z.union([
  z.object({ ids: z.array(z.string()).min(1).max(500) }),
  z.object({ query: z.string().max(2000) }),
]);
export type BulkSelection = z.input<typeof bulkSelectionSchema>;

export const savedFilterSchema = z.object({ name: required("Name", 50) });

export const taskSchema = z.object({
  title: required("Title"),
  priority: z.enum(TASK_PRIORITIES),
  dueDate: optionalDate,
  contactId: optional(),
  dealId: optional(),
  ownerId: optional(),
});

export const stageSchema = z.object({
  name: required("Name", 50),
  probability: z.coerce.number("Enter a number").int().min(0, "0 to 100").max(100, "0 to 100"),
  type: z.enum(STAGE_TYPES),
});

const leadBase = z.object({
  firstName: required("First name"),
  lastName: required("Last name"),
  email: optionalEmail,
  phone: optional(50),
  companyName: optional(),
  jobTitle: optional(),
  companySize: optionalCount,
  territory: optional(),
});

export const leadSchema = leadBase.extend({
  source: optional().transform((v) => v ?? "manual"),
  status: z.enum(LEAD_STATUSES).default("new"),
  ownerId: optional(),
});

/** Input from the public form and the webhook. */
export const captureSchema = leadBase.extend({
  email: z
    .email("Enter a valid email")
    .max(200)
    .transform((v) => v.toLowerCase()),
  message: optional(2000),
  source: optional(100),
  // "on" from the form's checkbox, true from the webhook
  consent: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => v === true || v === "on" || v === "true"),
});
export type CaptureInput = z.output<typeof captureSchema>;

export const leadEventSchema = z.object({
  email: z.email().transform((v) => v.toLowerCase()),
  type: z.enum(LEAD_EVENTS),
  detail: optional(500),
});

export const convertSchema = z.object({
  contactId: optional(), // blank = create one
  companyId: optional(), // blank = create one from the lead's company name
  title: required("Deal title"),
  value: dealSchema.shape.value,
  stageId: required("Stage"),
  closeDate: optionalDate,
});

export const inviteSchema = z.object({
  email: z.email("Enter a valid email").transform((v) => v.toLowerCase()),
  role: z.enum(["admin", "manager", "rep"]),
});

export const acceptInviteSchema = z.object({
  name: required("Name", 100),
  password: z.string().min(8, "Use at least 8 characters").max(128, "Password is too long"),
});

export const customFieldSchema = z
  .object({
    entity: z.enum(FIELD_ENTITIES),
    label: required("Label", 50),
    type: z.enum(FIELD_TYPES),
    options: z
      .string()
      .max(1000)
      .optional()
      .transform((v) =>
        [
          ...new Set(
            (v ?? "")
              .split(",")
              .map((o) => o.trim())
              .filter(Boolean),
          ),
        ].join(","),
      ),
  })
  .refine((f) => f.type !== "select" || f.options, {
    path: ["options"],
    message: "Add at least one option",
  });

export const playbookItemSchema = z
  .object({
    kind: z.enum(PLAYBOOK_KINDS),
    title: required("Title"),
    body: optional(5000),
    required: z
      .string()
      .optional()
      .transform((v) => v === "on"),
  })
  .refine((i) => i.kind !== "template" || i.body, { path: ["body"], message: "Write the message" })
  // Only checklist items can be ticked off, so only they can be required.
  .transform((i) => ({ ...i, required: i.kind === "checklist" && i.required }));

export const routingRuleSchema = z.object({
  field: z.enum(ROUTING_FIELDS),
  value: required("Value").transform((v) => v.toLowerCase()),
  ownerId: required("Owner"),
});

export const consentSchema = z.object({ consent: z.enum(CONSENT), consentNote: optional(500) });

const price = z
  .string()
  .trim()
  .regex(/^\d{1,8}(\.\d{1,2})?$/, "Enter a price such as 49.99")
  .transform((v) => Math.round(Number(v) * 100));

export const productSchema = z
  .object({ name: required("Name"), sku: optional(50), description: optional(1000), price })
  .transform(({ price, ...rest }) => ({ ...rest, priceCents: price }));

export const quoteSchema = z.object({ validUntil: optionalDate, notes: optional(2000) });

export const quoteLinesSchema = z
  .array(
    z
      .object({
        productId: z.string().nullable(),
        description: required("A description"),
        quantity: z.coerce
          .number("Enter a quantity")
          .int("Use whole numbers")
          .min(1, "The quantity must be at least 1")
          .max(100_000, "The quantity is too large"),
        price,
        discount: z.coerce
          .number("Enter a discount")
          .int("Use a whole percentage")
          .min(0, "The discount can't be negative")
          .max(100, "The discount can't be over 100%"),
      })
      .transform(({ price, ...rest }) => ({ ...rest, priceCents: price })),
    "Add at least one line",
  )
  .min(1, "Add at least one line")
  .max(100, "Use at most 100 lines");

export const targetSchema = z.object({
  userId: required("Person"),
  month: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/, "Use the form 2027-01"),
  months: z.coerce.number("Enter a number").int().min(1, "At least 1").max(12, "At most 12"),
  amount: z.coerce
    .number("Enter a number")
    .int("Use whole dollars")
    .min(0, "Can't be negative")
    .max(2_000_000_000, "Too large"),
});

export const milestoneSchema = z.object({ title: required("Title"), dueDate: optionalDate });

export type ImportReport = {
  created: number;
  duplicates: number;
  errors: { row: number; message: string }[];
};

export type ActionResult = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  redirectTo?: string;
  /** The form asks the user to confirm, then resubmits with `confirmed` set to this key. */
  confirm?: { key: string; message: string; links: { href: string; label: string }[] };
  /** Shown once, with a copy button. */
  secret?: { label: string; value: string };
  report?: ImportReport;
};
