"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useContext, useId, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { Hint } from "@/components/crm/hint";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult, ImportReport } from "@/types/crm";

type FormAction = (formData: FormData) => Promise<ActionResult>;

const FieldErrors = createContext<ActionResult["fieldErrors"]>({});

export function ActionForm({
  action,
  submitLabel = "Save",
  submitHint = "Save your changes",
  onDone,
  children,
}: {
  action: FormAction;
  submitLabel?: string;
  submitHint?: string;
  /** Not called while the result still needs the user's attention. */
  onDone?: () => void;
  children: ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult>();

  // onSubmit rather than <form action>, which would clear the inputs after a failed save.
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    // The browser knows the user's time zone and the server doesn't, so send an absolute time.
    for (const input of form.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')) {
      if (input.value) data.set(input.name, new Date(input.value).toISOString());
    }
    startTransition(async () => {
      const next = await action(data);
      setResult(next);
      if (!next.ok || next.confirm || next.secret || next.report) return;
      if (next.message) toast.success(next.message);
      onDone?.();
      if (next.redirectTo) router.push(next.redirectTo);
    });
  }

  if (result?.secret) return <Secret {...result.secret} />;
  if (result?.report) return <Report {...result.report} />;
  const { confirm } = result ?? {};

  return (
    <FieldErrors value={result?.fieldErrors}>
      <form onSubmit={submit} className="grid gap-4" noValidate>
        {children}
        {result && !result.ok && (
          <p role="alert" className="text-sm text-destructive">
            {result.message}
          </p>
        )}
        {confirm && (
          <div role="alert" className="rounded-lg border bg-muted/50 p-3 text-sm">
            <input type="hidden" name="confirmed" value={confirm.key} />
            <p>{confirm.message}</p>
            {confirm.links.map((link) => (
              <Link key={link.href} href={link.href} className="mt-1 block underline">
                {link.label}
              </Link>
            ))}
          </div>
        )}
        <Hint
          hint={confirm ? "Create a separate record even though this looks like a duplicate" : submitHint}
        >
          <Button type="submit" disabled={pending} className="justify-self-end">
            {pending ? "Saving…" : confirm ? "Create anyway" : submitLabel}
          </Button>
        </Hint>
      </form>
    </FieldErrors>
  );
}

function Secret({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-3">
      <p className="text-sm">{label}</p>
      <div className="flex gap-2">
        <Input readOnly value={value} aria-label="Value to copy" onFocus={(e) => e.target.select()} />
        <CopyButton text={value} hint="Copy this to the clipboard" />
      </div>
    </div>
  );
}

export function CopyButton({ text, label = "Copy", hint }: { text: string; label?: string; hint: string }) {
  return (
    <Hint hint={hint}>
      <Button
        type="button"
        variant="outline"
        onClick={() =>
          navigator.clipboard.writeText(text).then(
            () => toast.success("Copied"),
            () => toast.error("Couldn't copy. Select the text and copy it yourself."),
          )
        }
      >
        {label}
      </Button>
    </Hint>
  );
}

function Report({ created, duplicates, errors }: ImportReport) {
  return (
    <div role="status" className="grid gap-2 text-sm">
      <p>
        {created} imported, {duplicates} skipped as duplicates, {errors.length} with errors.
      </p>
      {errors.length > 0 && (
        <ul className="max-h-48 overflow-y-auto rounded-lg border p-3 text-muted-foreground">
          {errors.map((e) => (
            <li key={e.row}>
              Line {e.row}: {e.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function FormDialog({
  trigger,
  hint,
  title,
  description,
  action,
  submitLabel,
  submitHint = "Save and close this window",
  children,
}: {
  trigger: ReactNode;
  /** Explains the trigger button. */
  hint: string;
  title: string;
  description?: string;
  action: FormAction;
  submitLabel?: string;
  submitHint?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Hint hint={hint}>
        <DialogTrigger asChild>{trigger}</DialogTrigger>
      </Hint>
      <DialogContent
        showCloseButton={false}
        className="max-h-[90vh] overflow-y-auto sm:max-w-lg"
        {...(description ? {} : { "aria-describedby": undefined })}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <ActionForm
          action={action}
          submitLabel={submitLabel}
          submitHint={submitHint}
          onDone={() => setOpen(false)}
        >
          {children}
        </ActionForm>
        <Hint hint="Close this window. Anything not saved is lost">
          <DialogClose asChild>
            <Button variant="ghost" size="icon-sm" className="absolute top-2 right-2" aria-label="Close">
              <X />
            </Button>
          </DialogClose>
        </Hint>
      </DialogContent>
    </Dialog>
  );
}

function FieldShell({
  name,
  label,
  hint,
  children,
}: {
  name: string;
  label: string;
  hint?: string;
  children: (props: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode;
}) {
  const id = useId();
  const error = useContext(FieldErrors)?.[name]?.[0];
  const note = error ?? hint;
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": note ? `${id}-note` : undefined,
      })}
      {note && (
        <p id={`${id}-note`} className={error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
          {note}
        </p>
      )}
    </div>
  );
}

type FieldProps = { name: string; label: string; hint?: string };

export function Field({
  name,
  label,
  hint,
  ...input
}: FieldProps & Omit<React.ComponentProps<typeof Input>, "name">) {
  return (
    <FieldShell name={name} label={label} hint={hint}>
      {(a11y) => <Input name={name} {...input} {...a11y} />}
    </FieldShell>
  );
}

/** A date and time in the viewer's time zone. Starts at the current time unless given a value. */
export function DateTimeField({ name, label, value }: FieldProps & { value?: Date }) {
  const [initial] = useState(() => {
    const d = value ?? new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  });
  return <Field name={name} label={label} type="datetime-local" defaultValue={initial} />;
}

export function TextareaField({ name, label, hint, defaultValue }: FieldProps & { defaultValue?: string }) {
  return (
    <FieldShell name={name} label={label} hint={hint}>
      {(a11y) => <Textarea name={name} defaultValue={defaultValue} rows={3} {...a11y} />}
    </FieldShell>
  );
}

export function CheckboxField({ name, label, defaultChecked }: FieldProps & { defaultChecked?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} name={name} defaultChecked={defaultChecked} />
      <Label htmlFor={id}>{label}</Label>
    </div>
  );
}

export type Option = { value: string; label: string };

export function SelectField({
  name,
  label,
  hint,
  options,
  defaultValue,
  emptyLabel,
}: FieldProps & { options: Option[]; defaultValue?: string | null; emptyLabel?: string }) {
  return (
    <FieldShell name={name} label={label} hint={hint}>
      {(a11y) => (
        <NativeSelect name={name} defaultValue={defaultValue ?? ""} className="w-full" {...a11y}>
          {emptyLabel !== undefined && <NativeSelectOption value="">{emptyLabel}</NativeSelectOption>}
          {options.map((o) => (
            <NativeSelectOption key={o.value} value={o.value}>
              {o.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      )}
    </FieldShell>
  );
}
