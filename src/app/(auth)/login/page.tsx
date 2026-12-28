import type { Metadata } from "next";
import { LoginForm } from "@/components/crm/auth-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Sign in</h1>
      <LoginForm />
      <p className="mt-4 text-sm text-muted-foreground">
        Accounts are by invitation. Ask an admin if you need one.
      </p>
    </>
  );
}
