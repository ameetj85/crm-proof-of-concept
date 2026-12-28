"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Hint } from "@/components/crm/hint";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { ActionResult } from "@/types/crm";

type Run = () => Promise<ActionResult>;

function useAction() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const run = (action: Run) =>
    startTransition(async () => {
      const result = await action();
      if (!result.ok) toast.error(result.message ?? "Something went wrong.");
      else if (result.message) toast.success(result.message);
      if (result.ok && result.redirectTo) router.push(result.redirectTo);
    });
  return { pending, run };
}

/** `hint` is required so that no button ships without one. */
type ButtonProps = Omit<React.ComponentProps<typeof Button>, "onClick"> & { hint: string };

export function ActionButton({ action, hint, ...props }: ButtonProps & { action: Run }) {
  const { pending, run } = useAction();
  return (
    <Hint hint={hint}>
      <Button {...props} disabled={pending || props.disabled} onClick={() => run(action)} />
    </Hint>
  );
}

export function ConfirmButton({
  action,
  title,
  description,
  confirmLabel,
  hint,
  ...props
}: ButtonProps & { action: Run; title: string; description: string; confirmLabel: string }) {
  const { pending, run } = useAction();
  return (
    <AlertDialog>
      <Hint hint={hint}>
        <AlertDialogTrigger asChild>
          <Button {...props} disabled={pending || props.disabled} />
        </AlertDialogTrigger>
      </Hint>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Hint hint="Go back without changing anything">
            <AlertDialogCancel>Cancel</AlertDialogCancel>
          </Hint>
          <Hint hint={hint}>
            <AlertDialogAction onClick={() => run(action)}>{confirmLabel}</AlertDialogAction>
          </Hint>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function DoneCheckbox({
  done,
  label,
  hint,
  action,
}: {
  done: boolean;
  label: string;
  hint: string;
  action: (done: boolean) => Promise<ActionResult>;
}) {
  const { pending, run } = useAction();
  return (
    <Hint hint={hint}>
      <span className="inline-flex">
        <Checkbox
          checked={done}
          disabled={pending}
          aria-label={label}
          onCheckedChange={(next) => run(() => action(next === true))}
        />
      </span>
    </Hint>
  );
}

export function RoleSelect({
  value,
  roles,
  label,
  disabled,
  action,
}: {
  value: string;
  roles: readonly string[];
  label: string;
  disabled?: boolean;
  action: (role: string) => Promise<ActionResult>;
}) {
  const { pending, run } = useAction();
  return (
    <Hint
      hint={
        disabled
          ? "You can't change your own role. Ask another admin"
          : "Reps see their own records, managers see everyone's, admins also manage users and settings"
      }
    >
      <span className="inline-flex">
        <NativeSelect
          size="sm"
          aria-label={label}
          value={value}
          disabled={disabled || pending}
          onChange={(e) => {
            const role = e.target.value;
            run(() => action(role));
          }}
        >
          {roles.map((r) => (
            <NativeSelectOption key={r} value={r}>
              {r}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </span>
    </Hint>
  );
}
