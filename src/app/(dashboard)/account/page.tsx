import type { Metadata } from "next";
import { ChangePasswordForm, TwoFactorSettings } from "@/components/crm/account";
import { Details, PageHeader, Section } from "@/components/crm/page-parts";
import { requireSignedIn } from "@/lib/access";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage() {
  const user = await requireSignedIn();
  return (
    <>
      <PageHeader title="My account" />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Section title="Two-factor sign-in">
          <TwoFactorSettings enabled={user.twoFactor} required={user.role === "admin"} />
        </Section>
        <div className="grid gap-6">
          <Section title="Details">
            <Details
              items={[
                ["Name", user.name],
                ["Email", user.email],
                ["Role", user.role],
              ]}
            />
          </Section>
          <Section title="Password">
            <ChangePasswordForm />
          </Section>
        </div>
      </div>
    </>
  );
}
