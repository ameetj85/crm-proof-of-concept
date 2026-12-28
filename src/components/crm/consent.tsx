import { setConsent } from "@/actions/privacy";
import { FormDialog, SelectField, TextareaField } from "@/components/crm/form";
import { LocalTime } from "@/components/crm/local-time";
import { Details, Section } from "@/components/crm/page-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CONSENT } from "@/types/crm";

const LABELS: Record<string, string> = { unknown: "Not recorded", given: "Given", withdrawn: "Withdrawn" };

type Consent = { id: string; consent: string; consentAt: Date | null; consentNote: string | null };

export const NoContactBadge = ({ row }: { row: Consent }) =>
  row.consent === "withdrawn" && <Badge variant="destructive">Do not contact</Badge>;

/** Whether this person agreed to be contacted. */
export function ConsentSection({ entity, row }: { entity: "contact" | "lead"; row: Consent }) {
  return (
    <Section
      title="Consent to contact"
      action={
        <FormDialog
          title="Record consent"
          hint="Record whether this person agreed to be contacted"
          action={setConsent.bind(null, entity, row.id)}
          trigger={
            <Button size="sm" variant="outline">
              Record
            </Button>
          }
        >
          <SelectField
            name="consent"
            label="Consent"
            options={CONSENT.map((c) => ({ value: c, label: LABELS[c] }))}
            defaultValue={row.consent}
          />
          <TextareaField
            name="consentNote"
            label="How do you know?"
            hint="For example: signed form at the March trade fair"
            defaultValue={row.consentNote ?? ""}
          />
        </FormDialog>
      }
    >
      <Details
        items={[
          ["Status", LABELS[row.consent]],
          ...(row.consentAt
            ? ([
                ["Recorded", <LocalTime key="at" value={row.consentAt} />],
                ["How", row.consentNote],
              ] as [string, React.ReactNode][])
            : []),
        ]}
      />
    </Section>
  );
}
