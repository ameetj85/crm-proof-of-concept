import type { Metadata } from "next";
import { submitLeadForm } from "@/actions/leads";
import { ActionForm, CheckboxField, Field, TextareaField } from "@/components/crm/form";

export const metadata: Metadata = { title: { absolute: "Contact us" } };

/** Public. Add ?source=… (or utm_source) to the link to attribute the leads it brings in. */
export default async function LeadFormPage({ searchParams }: PageProps<"/forms/lead">) {
  const params = await searchParams;
  const source = [params.source, params.utm_source].find((s) => typeof s === "string") ?? "";
  return (
    <main className="mx-auto grid max-w-lg gap-6 p-6 md:py-16">
      {params.sent ? (
        <div role="status">
          <h1 className="text-xl font-semibold">Thank you</h1>
          <p className="mt-2 text-muted-foreground">We&apos;ll be in touch soon.</p>
        </div>
      ) : (
        <>
          <h1 className="text-xl font-semibold">Contact us</h1>
          <ActionForm
            action={submitLeadForm.bind(null, String(source))}
            submitLabel="Send"
            submitHint="Send us your message"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field name="firstName" label="First name" autoComplete="given-name" />
              <Field name="lastName" label="Last name" autoComplete="family-name" />
              <Field name="email" label="Work email" type="email" autoComplete="email" />
              <Field name="phone" label="Phone (optional)" type="tel" autoComplete="tel" />
              <Field name="companyName" label="Company" autoComplete="organization" />
              <Field name="companySize" label="Number of employees" type="number" min={1} />
            </div>
            <Field name="territory" label="Country or region" />
            <TextareaField name="message" label="How can we help?" />
            <CheckboxField
              name="consent"
              label="You may also contact me about other products and offers (optional)"
            />
            <div aria-hidden className="absolute -left-[9999px]">
              <input name="website" tabIndex={-1} autoComplete="off" />
            </div>
          </ActionForm>
        </>
      )}
    </main>
  );
}
