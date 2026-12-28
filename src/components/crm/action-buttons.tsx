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

type ButtonProps = Omit<React.ComponentProps<typeof Button>, "onClick">;

export function ActionButton({ action, ...props }: ButtonProps & { action: Run }) {
  const { pending, run } = useAction();
  return <Button {...props} disabled={pending || props.disabled} onClick={() => run(action)} />;
}

export function ConfirmButton({
  action,
  title,
  description,
  confirmLabel,
  ...props
}: ButtonProps & { action: Run; title: string; description: string; confirmLabel: string }) {
  const { pending, run } = useAction();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button {...props} disabled={pending || props.disabled} />
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => run(action)}>{confirmLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function DoneCheckbox({
  done,
  label,
  action,
}: {
  done: boolean;
  label: string;
  action: (done: boolean) => Promise<ActionResult>;
}) {
  const { pending, run } = useAction();
  return (
    <Checkbox
      checked={done}
      disabled={pending}
      aria-label={label}
      onCheckedChange={(next) => run(() => action(next === true))}
    />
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
  );
}
