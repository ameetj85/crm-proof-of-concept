import type { Metadata } from "next";
import { createCustomField, deleteCustomField, updateCustomField } from "@/actions/settings";
import { ConfirmButton } from "@/components/crm/action-buttons";
import { Field, FormDialog, SelectField } from "@/components/crm/form";
import { Empty, PageHeader, Section } from "@/components/crm/page-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requirePagePermission } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { FIELD_ENTITIES, FIELD_TYPES } from "@/types/crm";

export const metadata: Metadata = { title: "Custom fields" };

const TITLES = { contact: "Contacts", company: "Companies", deal: "Deals", lead: "Leads" };
const options = (values: readonly string[]) => values.map((v) => ({ value: v, label: v }));

export default async function FieldsPage() {
  await requirePagePermission({ customField: ["manage"] });
  const fields = await prisma.customField.findMany({
    orderBy: { position: "asc" },
    include: { _count: { select: { values: true } } },
  });
  return (
    <>
      <PageHeader title="Custom fields">
        <FormDialog
          title="New field"
          hint="Add your own field to contacts, companies, deals or leads"
          description="Drop-down (select) fields also become filters on the list page."
          submitLabel="Create field"
          action={createCustomField}
          trigger={<Button>New field</Button>}
        >
          <SelectField name="entity" label="On" options={options(FIELD_ENTITIES)} defaultValue="contact" />
          <Field name="label" label="Label" />
          <SelectField name="type" label="Type" options={options(FIELD_TYPES)} defaultValue="text" />
          <Field name="options" label="Options" hint="For select fields. Separate with commas" />
        </FormDialog>
      </PageHeader>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {FIELD_ENTITIES.map((entity) => {
          const rows = fields.filter((f) => f.entity === entity);
          return (
            <Section key={entity} title={TITLES[entity]}>
              {rows.length === 0 && <Empty>No custom fields.</Empty>}
              <ul className="grid gap-2 text-sm">
                {rows.map((f) => (
                  <li key={f.id} className="flex items-center gap-2">
                    <span className="font-medium">{f.label}</span>
                    <Badge variant="outline">{f.type}</Badge>
                    <span className="mr-auto truncate text-muted-foreground">
                      {f.options.replaceAll(",", ", ")}
                    </span>
                    <FormDialog
                      title="Edit field"
                      hint="Change this field's label or options"
                      action={updateCustomField.bind(null, f.id)}
                      trigger={
                        <Button size="sm" variant="ghost" aria-label={`Edit ${f.label}`}>
                          Edit
                        </Button>
                      }
                    >
                      <Field name="label" label="Label" defaultValue={f.label} />
                      {f.type === "select" && (
                        <Field
                          name="options"
                          label="Options"
                          hint="Separate with commas"
                          defaultValue={f.options}
                        />
                      )}
                    </FormDialog>
                    <ConfirmButton
                      size="sm"
                      variant="ghost"
                      aria-label={`Delete ${f.label}`}
                      title={`Delete ${f.label}?`}
                      hint="Delete this field and every value saved in it"
                      description={`Its value is erased from ${f._count.values} record(s). This can't be undone.`}
                      confirmLabel="Delete field"
                      action={deleteCustomField.bind(null, f.id)}
                    >
                      Delete
                    </ConfirmButton>
                  </li>
                ))}
              </ul>
            </Section>
          );
        })}
      </div>
    </>
  );
}
