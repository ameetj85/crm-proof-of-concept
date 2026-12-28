"use client";

import { useRouter } from "next/navigation";
import { Field, FormDialog } from "@/components/crm/form";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/types/crm";

export function UploadButton({ target }: { target: Record<string, string> }) {
  const router = useRouter();
  const upload = async (data: FormData): Promise<ActionResult> => {
    for (const [key, value] of Object.entries(target)) data.set(key, value);
    try {
      const response = await fetch("/api/attachments", { method: "POST", body: data });
      if (!response.ok || response.redirected) throw new Error();
      const result: ActionResult = await response.json();
      if (result.ok) router.refresh();
      return result;
    } catch {
      return { ok: false, message: "The upload failed. Check the file is under 10 MB and try again." };
    }
  };
  return (
    <FormDialog
      title="Add a file"
      description="Up to 10 MB. Anyone who can open this record can download it."
      hint="Attach a contract, proposal or other file"
      submitLabel="Upload"
      submitHint="Save the file on this record"
      action={upload}
      trigger={
        <Button size="sm" variant="outline">
          Add file
        </Button>
      }
    >
      <Field name="file" label="File" type="file" />
    </FormDialog>
  );
}
