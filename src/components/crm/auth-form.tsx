"use client";

import Link from "next/link";
import { useState } from "react";
import { acceptInvitation } from "@/actions/invitations";
import { ActionForm, Field } from "@/components/crm/form";
import { Hint } from "@/components/crm/hint";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { authError } from "@/lib/auth-error";
import type { ActionResult } from "@/types/crm";

export function LoginForm() {
  async function submit(data: FormData): Promise<ActionResult> {
    const { data: result, error } = await authClient.signIn.email({
      email: String(data.get("email")),
      password: String(data.get("password")),
    });
    if (error) return authError(error);
    return { ok: true, redirectTo: "twoFactorRedirect" in result ? "/two-factor" : "/dashboard" };
  }
  return (
    <>
      <ActionForm action={submit} submitLabel="Sign in" submitHint="Sign in to the CRM">
        <Field name="email" label="Email" type="email" autoComplete="email" />
        <Field name="password" label="Password" type="password" autoComplete="current-password" />
      </ActionForm>
      <Link className="mt-4 inline-block text-sm underline" href="/forgot-password">
        Forgot password?
      </Link>
    </>
  );
}

/** The second step of signing in, for accounts with two-factor turned on. */
export function TwoFactorForm() {
  const [backup, setBackup] = useState(false);
  async function submit(data: FormData): Promise<ActionResult> {
    const code = String(data.get("code")).trim();
    const { error } = backup
      ? await authClient.twoFactor.verifyBackupCode({ code })
      : await authClient.twoFactor.verifyTotp({ code: code.replace(/\s/g, "") });
    return error ? authError(error) : { ok: true, redirectTo: "/dashboard" };
  }
  return (
    <>
      <ActionForm
        key={String(backup)}
        action={submit}
        submitLabel="Sign in"
        submitHint="Check the code and sign in"
      >
        {backup ? (
          <Field name="code" label="Backup code" autoComplete="off" hint="Each backup code works once" />
        ) : (
          <Field
            name="code"
            label="Code from your authenticator app"
            inputMode="numeric"
            autoComplete="one-time-code"
          />
        )}
      </ActionForm>
      <Hint
        hint={backup ? "Use the 6-digit code from your phone" : "Use one of the codes you saved during setup"}
      >
        <Button variant="link" className="mt-2 px-0" onClick={() => setBackup(!backup)}>
          {backup ? "Use your authenticator app" : "Use a backup code"}
        </Button>
      </Hint>
    </>
  );
}

export function ForgotPasswordForm() {
  const [sentTo, setSentTo] = useState<string>();
  async function submit(data: FormData): Promise<ActionResult> {
    const email = String(data.get("email")).trim();
    const { error } = await authClient.requestPasswordReset({ email });
    if (error) return authError(error);
    setSentTo(email);
    return { ok: true };
  }
  if (sentTo) {
    // Never says whether the account exists.
    return (
      <p role="status" className="text-sm">
        If {sentTo} has an account, a reset link is on its way. It works once, for an hour.
      </p>
    );
  }
  return (
    <ActionForm
      action={submit}
      submitLabel="Email me a link"
      submitHint="Get a link to choose a new password"
    >
      <Field name="email" label="Email" type="email" autoComplete="email" />
    </ActionForm>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  async function submit(data: FormData): Promise<ActionResult> {
    const { error } = await authClient.resetPassword({ token, newPassword: String(data.get("password")) });
    if (error) return authError(error);
    return { ok: true, message: "Password changed. Sign in with the new one.", redirectTo: "/login" };
  }
  return (
    <ActionForm
      action={submit}
      submitLabel="Change password"
      submitHint="Save the new password and sign out everywhere"
    >
      <Field
        name="password"
        label="New password"
        type="password"
        autoComplete="new-password"
        hint="At least 8 characters"
      />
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
