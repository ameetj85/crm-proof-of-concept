import type { Metadata } from "next";
import Link from "next/link";
import { ForgotPasswordForm } from "@/components/crm/auth-form";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Forgot password</h1>
      <ForgotPasswordForm />
      <p className="mt-4 text-sm text-muted-foreground">
        No email after a few minutes? An admin can create a reset link for you.{" "}
        <Link className="text-foreground underline" href="/login">
          Back to sign in
        </Link>
      </p>
    </>
  );
}
