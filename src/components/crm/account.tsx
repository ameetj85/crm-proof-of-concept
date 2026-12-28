"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { renderSVG } from "uqr";
import { ActionForm, CopyButton, Field, FormDialog } from "@/components/crm/form";
import { Hint } from "@/components/crm/hint";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { authError } from "@/lib/auth-error";
import type { ActionResult } from "@/types/crm";

const PasswordField = () => (
  <Field name="password" label="Your password" type="password" autoComplete="current-password" />
);

export function ChangePasswordForm() {
  const [version, setVersion] = useState(0);
  async function submit(data: FormData): Promise<ActionResult> {
    const { error } = await authClient.changePassword({
      currentPassword: String(data.get("current")),
      newPassword: String(data.get("password")),
      revokeOtherSessions: true,
    });
    return error ? authError(error) : { ok: true, message: "Password changed" };
  }
  return (
    // The new key empties the form after a change.
    <ActionForm
      key={version}
      action={submit}
      onDone={() => setVersion(version + 1)}
      submitLabel="Change password"
      submitHint="Save the new password and sign out your other devices"
    >
      <Field name="current" label="Current password" type="password" autoComplete="current-password" />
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

function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  return (
    <div className="grid gap-3 text-sm">
      <p>
        Save these backup codes somewhere safe, away from your phone. Each one gets you in once if you lose
        it. They won&apos;t be shown again.
      </p>
      <ul aria-label="Backup codes" className="grid grid-cols-2 gap-1 rounded-lg bg-muted/50 p-3 font-mono">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="flex justify-end gap-2">
        <CopyButton text={codes.join("\n")} label="Copy codes" hint="Copy all the codes to the clipboard" />
        <Hint hint="Close this. The codes won't be shown again">
          <Button onClick={onDone}>I&apos;ve saved them</Button>
        </Hint>
      </div>
    </div>
  );
}

type Setup = { uri: string; codes: string[]; confirmed: boolean };

export function TwoFactorSettings({ enabled, required }: { enabled: boolean; required: boolean }) {
  const router = useRouter();
  const [setup, setSetup] = useState<Setup>();
  const [newCodes, setNewCodes] = useState<string[]>();

  const finish = () => {
    setSetup(undefined);
    setNewCodes(undefined);
    router.refresh();
  };

  async function start(data: FormData): Promise<ActionResult> {
    const { data: result, error } = await authClient.twoFactor.enable({
      password: String(data.get("password")),
    });
    if (error) return authError(error);
    if (result.method !== "totp") return { ok: false, message: "Something went wrong. Try again." };
    setSetup({ uri: result.totpURI, codes: result.backupCodes, confirmed: false });
    return { ok: true };
  }

  async function confirm(data: FormData): Promise<ActionResult> {
    const { error } = await authClient.twoFactor.verifyTotp({
      code: String(data.get("code")).replace(/\s/g, ""),
    });
    if (error) return authError(error);
    setSetup((s) => s && { ...s, confirmed: true });
    return { ok: true, message: "Two-factor sign-in is on" };
  }

  async function replaceCodes(data: FormData): Promise<ActionResult> {
    const { data: result, error } = await authClient.twoFactor.generateBackupCodes({
      password: String(data.get("password")),
    });
    if (error) return authError(error);
    setNewCodes(result.backupCodes);
    return { ok: true };
  }

  async function turnOff(data: FormData): Promise<ActionResult> {
    const { error } = await authClient.twoFactor.disable({ password: String(data.get("password")) });
    if (error) return authError(error);
    router.refresh();
    return { ok: true, message: "Two-factor sign-in is off" };
  }

  if (setup?.confirmed) return <BackupCodes codes={setup.codes} onDone={finish} />;
  if (newCodes) return <BackupCodes codes={newCodes} onDone={finish} />;

  if (setup) {
    const key = new URL(setup.uri).searchParams.get("secret") ?? "";
    return (
      <div className="grid gap-4 text-sm">
        <p>
          Scan this with an authenticator app such as Google Authenticator, Microsoft Authenticator or
          1Password.
        </p>
        {/* eslint-disable-next-line @next/next/no-img-element -- made in the browser, nothing to optimise */}
        <img
          alt="QR code for your authenticator app"
          className="size-44 rounded-lg bg-white p-2"
          src={`data:image/svg+xml,${encodeURIComponent(renderSVG(setup.uri))}`}
        />
        <p className="text-muted-foreground">
          Can&apos;t scan it? Type this key into the app:{" "}
          <code className="break-all text-foreground" data-testid="totp-key">
            {key}
          </code>
        </p>
        <ActionForm
          action={confirm}
          submitLabel="Turn on"
          submitHint="Check the code and turn on two-factor sign-in"
        >
          <Field
            name="code"
            label="6-digit code from the app"
            inputMode="numeric"
            autoComplete="one-time-code"
          />
        </ActionForm>
      </div>
    );
  }

  if (!enabled) {
    return (
      <div className="grid gap-4 text-sm">
        <p>
          {required
            ? "Admins can see and export everything, so your account needs a second step at sign-in. Set it up to continue."
            : "Protect your account with a code from your phone each time you sign in."}
        </p>
        <ActionForm action={start} submitLabel="Set up" submitHint="Connect an authenticator app">
          <PasswordField />
        </ActionForm>
      </div>
    );
  }

  return (
    <div className="grid gap-4 text-sm">
      <p>
        On. You&apos;ll be asked for a code from your authenticator app when you sign in.
        {required && " Admins need this, so if you turn it off you'll have to set it up again to continue."}
      </p>
      <div className="flex flex-wrap gap-2">
        <FormDialog
          title="New backup codes"
          description="Your old backup codes will stop working."
          hint="Replace your backup codes, for example if you've used or lost some"
          submitLabel="Create codes"
          submitHint="Create new codes and cancel the old ones"
          action={replaceCodes}
          trigger={<Button variant="outline">New backup codes</Button>}
        >
          <PasswordField />
        </FormDialog>
        <FormDialog
          title={required ? "Move to another phone" : "Turn off two-factor sign-in"}
          description={
            required
              ? "This disconnects your current authenticator app. You'll then set up the new one."
              : "Your password alone will be enough to sign in."
          }
          hint={
            required ? "Connect a different authenticator app" : "Stop asking for a code when you sign in"
          }
          submitLabel={required ? "Disconnect" : "Turn off"}
          submitHint={required ? "Disconnect the current app" : "Turn off two-factor sign-in"}
          action={turnOff}
          trigger={<Button variant="outline">{required ? "Move to another phone" : "Turn off"}</Button>}
        >
          <PasswordField />
        </FormDialog>
      </div>
    </div>
  );
}
