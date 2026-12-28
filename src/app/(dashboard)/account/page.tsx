import type { Metadata } from "next";
import { setTaskEmails } from "@/actions/personal";
import { ChangePasswordForm, TwoFactorSettings } from "@/components/crm/account";
import { DoneCheckbox } from "@/components/crm/action-buttons";
import { GoogleSettings } from "@/components/crm/google-settings";
import { Details, PageHeader, Section } from "@/components/crm/page-parts";
import { requireSignedIn } from "@/lib/access";
import { listParams } from "@/lib/queries";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const user = await requireSignedIn();
  const { get } = await listParams(searchParams);
  const ready = user.role !== "admin" || user.twoFactor;
  const { taskEmails } = await prisma.user.findUniqueOrThrow({
    where: { id: user.id },
    select: { taskEmails: true },
  });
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
          {/* Admins can't change anything else until two-factor sign-in is on. */}
          {ready && <GoogleSettings user={user} outcome={get("google")} />}
          {ready && (
            <Section title="Email">
              <div className="flex items-center gap-2 text-sm">
                <DoneCheckbox
                  done={taskEmails}
                  label="Daily task email"
                  hint="Get one email a day while you have tasks that are due or overdue"
                  action={setTaskEmails}
                />
                Email me my due and overdue tasks each morning
              </div>
            </Section>
          )}
          <Section title="Password">
            <ChangePasswordForm />
          </Section>
        </div>
      </div>
    </>
  );
}
