import { importCsv } from "@/actions/import";
import { Field, FormDialog } from "@/components/crm/form";
import { Button } from "@/components/ui/button";

const COLUMNS = {
  contacts: "First name, Last name, Email, Phone, Job title, Company, Tags",
  companies: "Name, Domain, Industry, Tags",
  leads: "First name, Last name, Email, Phone, Company, Job title, Company size, Territory, Source",
};

export function ImportButton({ entity }: { entity: keyof typeof COLUMNS }) {
  return (
    <FormDialog
      title={`Import ${entity}`}
      description={`Columns: ${COLUMNS[entity]}${entity === "leads" ? "" : ", and any custom field by its label"}. Managers can add Owner email. Duplicates are skipped. Up to 2,000 rows.`}
      hint={`Add many ${entity} at once from a spreadsheet saved as CSV`}
      submitLabel="Import"
      submitHint="Upload the file and add its rows"
      action={importCsv.bind(null, entity)}
      trigger={<Button variant="outline">Import CSV</Button>}
    >
      <Field name="file" label="CSV file" type="file" accept=".csv,text/csv" />
    </FormDialog>
  );
}
