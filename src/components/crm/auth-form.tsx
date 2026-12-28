"use client";

import { acceptInvitation } from "@/actions/invitations";
import { ActionForm, Field } from "@/components/crm/form";
import { authClient } from "@/lib/auth-client";
import type { ActionResult } from "@/types/crm";

export function LoginForm() {
  async function submit(data: FormData): Promise<ActionResult> {
    const { error } = await authClient.signIn.email({
      email: String(data.get("email")),
      password: String(data.get("password")),
    });
    if (error) return { ok: false, message: error.message ?? "Something went wrong. Try again." };
    return { ok: true, redirectTo: "/dashboard" };
  }
  return (
    <ActionForm action={submit} submitLabel="Sign in" submitHint="Sign in to the CRM">
      <Field name="email" label="Email" type="email" autoComplete="email" />
      <Field name="password" label="Password" type="password" autoComplete="current-password" />
    </ActionForm>
  );
}

export function AcceptInvitationForm({ token, email }: { token: string; email: string }) {
  return (
    <ActionForm
      action={acceptInvitation.bind(null, token)}
      submitLabel="Create account"
      submitHint="Create your account and sign in"
    >
      <Field name="email" label="Email" type="email" autoComplete="username" value={email} readOnly />
      <Field name="name" label="Name" autoComplete="name" />
      <Field
        name="password"
        label="Password"
        type="password"
        autoComplete="new-password"
        hint="At least 8 characters"
      />
    </ActionForm>
  );
}
