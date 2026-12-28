import type { Metadata } from "next";
import Link from "next/link";
import { TwoFactorForm } from "@/components/crm/auth-form";

export const metadata: Metadata = { title: "Enter your code" };

export default function TwoFactorPage() {
  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Enter your code</h1>
      <TwoFactorForm />
      <p className="mt-4 text-sm text-muted-foreground">
        Lost your phone and your backup codes? An admin can reset this for you.{" "}
        <Link className="text-foreground underline" href="/login">
          Start again
        </Link>
      </p>
    </>
  );
}
