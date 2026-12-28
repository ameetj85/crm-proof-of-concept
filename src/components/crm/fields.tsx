import { DealStageField } from "@/components/crm/deal-stage-field";
import { CheckboxField, Field, SelectField, TextareaField, type Option } from "@/components/crm/form";
import type {
  Company,
  Contact,
  CustomField,
  Deal,
  Lead,
  PipelineStage,
  PlaybookItem,
  Task,
} from "@/generated/prisma/client";
import { inputName, optionList, toCustomValues } from "@/lib/custom-fields";
import { toDateInput } from "@/lib/format";
import { LEAD_STATUSES, PLAYBOOK_KINDS, STAGE_TYPES, TASK_PRIORITIES } from "@/types/crm";

type Custom = { customValues: { fieldId: string; value: string }[] };
type Tagged = Custom & { tags: { name: string }[] };
const tagText = (row?: Tagged) => row?.tags.map((t) => t.name).join(", ");
const same = (values: readonly string[]) => values.map((v) => ({ value: v, label: v }));

function OwnerField({ owners, ownerId }: { owners: Option[] | null; ownerId: string }) {
  if (!owners) return null;
  return <SelectField name="ownerId" label="Owner" options={owners} defaultValue={ownerId} />;
}

const INPUT_TYPES: Record<string, string> = { number: "number", date: "date" };

function CustomFields({ fields, row }: { fields: CustomField[]; row?: Custom }) {
  const values = toCustomValues(row?.customValues ?? []);
  if (!fields.length) return null;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((f) => {
        const value = values.get(f.id) ?? "";
        if (f.type !== "select") {
          return (
            <Field
              key={f.id}
              name={inputName(f)}
              label={f.label}
              type={INPUT_TYPES[f.type] ?? "text"}
              step={f.type === "number" ? "any" : undefined}
              defaultValue={value}
            />
          );
        }
        const options = optionList(f);
        // Keep a value whose option was removed since.
        const all = value && !options.includes(value) ? [value, ...options] : options;
        return (
          <SelectField
            key={f.id}
            name={inputName(f)}
            label={f.label}
            options={same(all)}
            emptyLabel="None"
            defaultValue={value}
          />
        );
      })}
    </div>
  );
}

export function CompanyFields({
  company,
  fields,
  owners,
  userId,
}: {
  company?: Company & Tagged;
  fields: CustomField[];
  owners: Option[] | null;
  userId: string;
}) {
  return (
    <>
      <Field name="name" label="Name" defaultValue={company?.name} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="domain" label="Domain" defaultValue={company?.domain ?? ""} />
        <Field name="industry" label="Industry" defaultValue={company?.industry ?? ""} />
      </div>
      <Field name="tags" label="Tags" hint="Separate with commas" defaultValue={tagText(company)} />
      <CustomFields fields={fields} row={company} />
      <OwnerField owners={owners} ownerId={company?.ownerId ?? userId} />
    </>
  );
}

export function ContactFields({
  contact,
  fields,
  companies,
  companyId,
  owners,
  userId,
}: {
  contact?: Contact & Tagged;
  fields: CustomField[];
  companies: Option[];
  companyId?: string;
  owners: Option[] | null;
  userId: string;
}) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="firstName" label="First name" defaultValue={contact?.firstName} />
        <Field name="lastName" label="Last name" defaultValue={contact?.lastName} />
        <Field name="email" label="Email" type="email" defaultValue={contact?.email ?? ""} />
        <Field name="phone" label="Phone" type="tel" defaultValue={contact?.phone ?? ""} />
        <Field name="role" label="Job title" defaultValue={contact?.role ?? ""} />
        <SelectField
          name="companyId"
          label="Company"
          options={companies}
          emptyLabel="None"
          defaultValue={contact?.companyId ?? companyId}
        />
      </div>
      <Field name="tags" label="Tags" hint="Separate with commas" defaultValue={tagText(contact)} />
      <CustomFields fields={fields} row={contact} />
      <OwnerField owners={owners} ownerId={contact?.ownerId ?? userId} />
    </>
  );
}

export function DealFields({
  deal,
  fields,
  stages,
  companies,
  contacts,
  companyId,
  contactId,
  owners,
  userId,
}: {
  deal?: Deal & Custom;
  fields: CustomField[];
  stages: (Option & { type: string })[];
  companies: Option[];
  contacts: Option[];
  companyId?: string;
  contactId?: string;
  owners: Option[] | null;
  userId: string;
}) {
  return (
    <>
      <Field name="title" label="Title" defaultValue={deal?.title} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          name="value"
          label="Value (USD)"
          type="number"
          min={0}
          step={1}
          defaultValue={deal?.value ?? 0}
        />
        <Field
          name="closeDate"
          label="Expected close"
          type="date"
          defaultValue={toDateInput(deal?.closeDate)}
        />
        <DealStageField
          stages={stages}
          stageId={deal?.stageId ?? stages[0]?.value}
          reason={deal?.lostReason}
          note={deal?.lostNote}
        />
        <SelectField
          name="contactId"
          label="Contact"
          options={contacts}
          emptyLabel="None"
          defaultValue={deal?.contactId ?? contactId}
        />
        <SelectField
          name="companyId"
          label="Company"
          options={companies}
          emptyLabel={deal ? "None" : "Same as contact"}
          defaultValue={deal?.companyId ?? companyId}
        />
        <OwnerField owners={owners} ownerId={deal?.ownerId ?? userId} />
      </div>
      <CustomFields fields={fields} row={deal} />
    </>
  );
}

export function TaskFields({
  task,
  contactId,
  dealId,
  owners,
  userId,
}: {
  task?: Task;
  contactId?: string;
  dealId?: string;
  owners: Option[] | null;
  userId: string;
}) {
  return (
    <>
      <Field name="title" label="Title" defaultValue={task?.title} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="dueDate" label="Due date" type="date" defaultValue={toDateInput(task?.dueDate)} />
        <SelectField
          name="priority"
          label="Priority"
          options={same(TASK_PRIORITIES)}
          defaultValue={task?.priority ?? "medium"}
        />
      </div>
      <input type="hidden" name="contactId" value={task?.contactId ?? contactId ?? ""} />
      <input type="hidden" name="dealId" value={task?.dealId ?? dealId ?? ""} />
      <OwnerField owners={owners} ownerId={task?.ownerId ?? userId} />
    </>
  );
}

export function StageFields({ stage }: { stage?: PipelineStage }) {
  return (
    <>
      <Field name="name" label="Name" defaultValue={stage?.name} />
      <Field
        name="probability"
        label="Win probability (%)"
        type="number"
        min={0}
        max={100}
        defaultValue={stage?.probability ?? 50}
      />
      <SelectField
        name="type"
        label="Type"
        hint="Won and lost stages close the deal"
        options={same(STAGE_TYPES)}
        defaultValue={stage?.type ?? "open"}
      />
    </>
  );
}

export function LeadFields({
  lead,
  fields,
  owners,
  userId,
}: {
  lead?: Lead & Custom;
  fields: CustomField[];
  owners: Option[] | null;
  userId: string;
}) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="firstName" label="First name" defaultValue={lead?.firstName} />
        <Field name="lastName" label="Last name" defaultValue={lead?.lastName} />
        <Field name="email" label="Email" type="email" defaultValue={lead?.email ?? ""} />
        <Field name="phone" label="Phone" type="tel" defaultValue={lead?.phone ?? ""} />
        <Field name="companyName" label="Company" defaultValue={lead?.companyName ?? ""} />
        <Field name="jobTitle" label="Job title" defaultValue={lead?.jobTitle ?? ""} />
        <Field
          name="companySize"
          label="Company size"
          type="number"
          min={1}
          hint="Number of employees"
          defaultValue={lead?.companySize ?? ""}
        />
        <Field name="territory" label="Territory" defaultValue={lead?.territory ?? ""} />
        <Field name="source" label="Source" defaultValue={lead?.source ?? "manual"} />
        <SelectField
          name="status"
          label="Status"
          options={same(LEAD_STATUSES)}
          defaultValue={lead?.status ?? "new"}
        />
        <OwnerField owners={owners} ownerId={lead?.ownerId ?? userId} />
      </div>
      <CustomFields fields={fields} row={lead} />
    </>
  );
}

export function PlaybookFields({ item }: { item?: PlaybookItem }) {
  return (
    <>
      <SelectField
        name="kind"
        label="Type"
        options={same(PLAYBOOK_KINDS)}
        defaultValue={item?.kind ?? "checklist"}
      />
      <Field name="title" label="Title" defaultValue={item?.title} />
      <TextareaField
        name="body"
        label="Message"
        hint="For templates. You can use {{firstName}}, {{company}}, {{deal}} and {{me}}."
        defaultValue={item?.body ?? ""}
      />
      <CheckboxField
        name="required"
        label="Required before the deal can move forward (checklist only)"
        defaultChecked={item?.required}
      />
    </>
  );
}
