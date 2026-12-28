import { createAccessControl } from "better-auth/plugins/access";
import { adminAc, defaultStatements } from "better-auth/plugins/admin/access";

const crud = ["create", "read", "update", "delete"] as const;

export const statement = {
  ...defaultStatements,
  company: [...crud, "reassign"],
  contact: [...crud, "reassign"],
  deal: [...crud, "reassign"],
  activity: crud,
  task: [...crud, "reassign"],
  lead: [...crud, "reassign"],
  onboarding: ["read", "update", "reassign", "delete"],
  report: ["team"],
  target: ["manage"],
  product: ["manage"],
  quote: crud,
  attachment: crud,
  privacy: ["export", "erase"],
  customField: ["manage"],
  leadCapture: ["manage"],
  pipeline: ["manage"],
  audit: ["read"],
  backup: ["manage"],
} as const;

export const ac = createAccessControl(statement);

const teamRecords = {
  company: [...crud, "reassign"],
  contact: [...crud, "reassign"],
  deal: [...crud, "reassign"],
  activity: [...crud],
  task: [...crud, "reassign"],
  lead: [...crud, "reassign"],
  onboarding: ["read", "update", "reassign", "delete"],
  report: ["team"],
  target: ["manage"],
  product: ["manage"],
  quote: [...crud],
  attachment: [...crud],
} as const;

/** Reps archive; only managers and admins delete. */
const repVerbs = ["create", "read", "update"] as const;

export const roles = {
  admin: ac.newRole({
    ...adminAc.statements,
    ...teamRecords,
    privacy: ["export", "erase"],
    customField: ["manage"],
    leadCapture: ["manage"],
    pipeline: ["manage"],
    audit: ["read"],
    backup: ["manage"],
  }),
  manager: ac.newRole(teamRecords),
  // src/lib/access.ts narrows these to the rep's own records.
  rep: ac.newRole({
    company: [...repVerbs],
    contact: [...repVerbs],
    deal: [...repVerbs],
    activity: [...repVerbs],
    task: [...repVerbs],
    lead: [...repVerbs],
    onboarding: ["read", "update"],
    quote: [...repVerbs],
    attachment: [...repVerbs],
  }),
};

export const ROLES = ["admin", "manager", "rep"] as const;
export type Role = (typeof ROLES)[number];

export type Permissions = {
  [K in keyof typeof statement]?: (typeof statement)[K][number][];
};
