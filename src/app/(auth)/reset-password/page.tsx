import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/crm/auth-form";
import { isResetTokenValid } from "@/lib/recovery";

export const metadata: Metadata = {
  title: "Choose a new password",
  referrer: "no-referrer", // the URL contains the reset token
  robots: { index: false },
};

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const { token } = await searchParams;
  if (typeof token !== "string" || !(await isResetTokenValid(token))) {
    return (
      <>
        <h1 className="mb-2 text-xl font-semibold">Link expired</h1>
        <p className="text-sm text-muted-foreground">
          This link is missing, expired or already used.{" "}
          <Link className="text-foreground underline" href="/forgot-password">
            Get a new one
          </Link>
          .
        </p>
      </>
    );
  }
  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Choose a new password</h1>
      <ResetPasswordForm token={token} />
    </>
  );
}
