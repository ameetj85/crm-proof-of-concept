import type { Metadata } from "next";
import { createApiKey, createRoutingRule, deleteRoutingRule, revokeApiKey } from "@/actions/settings";
import { ConfirmButton } from "@/components/crm/action-buttons";
import { CopyButton, Field, FormDialog, SelectField } from "@/components/crm/form";
import { LocalTime } from "@/components/crm/local-time";
import { Empty, PageHeader, Section } from "@/components/crm/page-parts";
import { Button } from "@/components/ui/button";
import { requirePagePermission } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { ownerOptions } from "@/lib/queries";
import { ROUTING_FIELDS } from "@/types/crm";

export const metadata: Metadata = { title: "Lead capture" };

export default async function LeadCapturePage() {
  const user = await requirePagePermission({ leadCapture: ["manage"] });
  const [rules, keys, owners] = await Promise.all([
    prisma.routingRule.findMany({
      orderBy: { position: "asc" },
      include: { owner: { select: { name: true, banned: true } } },
    }),
    prisma.apiKey.findMany({ where: { revokedAt: null }, orderBy: { createdAt: "desc" } }),
    ownerOptions(user),
  ]);
  const base = process.env.BETTER_AUTH_URL ?? "";
  const formUrl = `${base}/forms/lead`;
  const example = `curl -X POST ${base}/api/leads \\
  -H "Authorization: Bearer YOUR_KEY" -H "Content-Type: application/json" \\
  -d '{"firstName":"Ada","lastName":"Lovelace","email":"ada@example.com","companySize":250,"territory":"UK"}'`;

  return (
    <>
      <PageHeader title="Lead capture" />
      <div className="grid gap-6">
        <Section
          title="Web form"
          action={
            <CopyButton text={formUrl} label="Copy link" hint="Copy the address of the public lead form" />
          }
        >
          <p className="text-sm">
            <a className="underline" href={formUrl} target="_blank" rel="noreferrer">
              {formUrl}
            </a>
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Add <code>?source=newsletter</code> to record where people came from.
          </p>
        </Section>
        <Section
          title="Routing rules"
          action={
            <FormDialog
              title="Add rule"
              hint="Send matching leads to a particular person"
              submitLabel="Add rule"
              action={createRoutingRule}
              trigger={
                <Button size="sm" variant="outline">
                  Add rule
                </Button>
              }
            >
              <SelectField
                name="field"
                label="When"
                options={ROUTING_FIELDS.map((f) => ({ value: f, label: f }))}
                defaultValue="territory"
              />
              <Field name="value" label="Is" hint="Capitals don't matter" />
              <SelectField
                name="ownerId"
                label="Assign to"
                options={owners ?? []}
                defaultValue={owners?.[0]?.value}
              />
            </FormDialog>
          }
        >
          <p className="mb-3 text-sm text-muted-foreground">
            The first match wins. Leads that match nothing go to the longest-standing admin.
          </p>
          {rules.length === 0 && <Empty>No rules yet.</Empty>}
          <ul className="grid gap-2 text-sm">
            {rules.map((r) => (
              <li key={r.id} className="flex items-center gap-3">
                <span className="mr-auto">
                  {r.field} is <strong>{r.value}</strong> → {r.owner.name}
                  {r.owner.banned && <span className="text-destructive"> (banned, rule skipped)</span>}
                </span>
                <ConfirmButton
                  size="sm"
                  variant="ghost"
                  aria-label={`Delete rule ${r.value}`}
                  title="Delete this rule?"
                  hint="Stop routing leads with this rule"
                  description="Leads already assigned stay where they are."
                  confirmLabel="Delete rule"
                  action={deleteRoutingRule.bind(null, r.id)}
                >
                  Delete
                </ConfirmButton>
              </li>
            ))}
          </ul>
        </Section>
        <Section
          title="API keys"
          action={
            <FormDialog
              title="New API key"
              hint="Let another system send leads here"
              submitLabel="Create key"
              submitHint="Create the key. It is shown only once"
              action={createApiKey}
              trigger={
                <Button size="sm" variant="outline">
                  New key
                </Button>
              }
            >
              <Field name="name" label="Name" hint="Used as the source when a lead doesn't give one" />
            </FormDialog>
          }
        >
          {keys.length === 0 && <Empty>No active keys.</Empty>}
          <ul className="grid gap-2 text-sm">
            {keys.map((k) => (
              <li key={k.id} className="flex items-center gap-3">
                <span className="font-medium">{k.name}</span>
                <span className="mr-auto text-muted-foreground">
                  {k.lastUsedAt ? (
                    <>
                      Last used <LocalTime value={k.lastUsedAt} />
                    </>
                  ) : (
                    "Never used"
                  )}
                </span>
                <ConfirmButton
                  size="sm"
                  variant="ghost"
                  aria-label={`Revoke ${k.name}`}
                  title={`Revoke ${k.name}?`}
                  hint="Stop this key from working"
                  description="Whatever uses this key stops working immediately."
                  confirmLabel="Revoke key"
                  action={revokeApiKey.bind(null, k.id)}
                >
                  Revoke
                </ConfirmButton>
              </li>
            ))}
          </ul>
          <pre className="mt-4 overflow-x-auto rounded-lg bg-muted/50 p-3 text-xs">{example}</pre>
          <p className="mt-2 text-xs text-muted-foreground">
            Report engagement to <code>/api/leads/events</code> with <code>email</code> and <code>type</code>:
            form_submission, email_open or email_click.
          </p>
        </Section>
      </div>
    </>
  );
}
