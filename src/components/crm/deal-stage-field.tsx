"use client";

import { useState } from "react";
import { SelectField, TextareaField, type Option } from "@/components/crm/form";
import { LOST_REASONS } from "@/types/crm";

export function LostFields({ reason, note }: { reason?: string | null; note?: string | null }) {
  return (
    <>
      <SelectField
        name="lostReason"
        label="Why was it lost?"
        emptyLabel="Choose a reason"
        options={LOST_REASONS.map((r) => ({ value: r, label: r }))}
        defaultValue={reason}
      />
      <TextareaField name="lostNote" label="What happened? (optional)" defaultValue={note ?? ""} />
    </>
  );
}

/** Asks for the reason as soon as a lost stage is chosen. */
export function DealStageField({
  stages,
  stageId,
  reason,
  note,
}: {
  stages: (Option & { type: string })[];
  stageId?: string;
  reason?: string | null;
  note?: string | null;
}) {
  const [chosen, setChosen] = useState(stageId);
  const lost = stages.find((s) => s.value === chosen)?.type === "lost";
  return (
    <>
      <div className="contents" onChange={(e) => setChosen((e.target as unknown as HTMLSelectElement).value)}>
        <SelectField name="stageId" label="Stage" options={stages} defaultValue={stageId} />
      </div>
      {lost && <LostFields reason={reason} note={note} />}
    </>
  );
}
