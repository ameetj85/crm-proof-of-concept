"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { bulkArchive, bulkReassign, bulkTag } from "@/actions/bulk";
import { ConfirmButton } from "@/components/crm/action-buttons";
import { Field, FormDialog, SelectField, type Option } from "@/components/crm/form";
import { Hint } from "@/components/crm/hint";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { ActionResult, BulkSelection, ListName } from "@/types/crm";

const Selection = createContext<{
  ids: string[];
  selected: Set<string>;
  setSelected: (next: Set<string>) => void;
}>({ ids: [], selected: new Set(), setSelected: () => {} });

type Props = {
  list: ListName;
  /** The rows on this page that the user may change. */
  ids: string[];
  /** How many the filters match in all, counting only rows the user may change. */
  total: number;
  /** The filters, for "select all". */
  query: string;
  /** Null for reps, who can't reassign. */
  owners: Option[] | null;
  archived: boolean;
  children: ReactNode;
};

/** Wraps a list so its rows can be ticked and changed together. */
export function BulkList(props: Props) {
  // Starts over when the rows change, so nothing out of sight stays selected.
  return <Bulk key={props.ids.join()} {...props} />;
}

function Bulk({ list, ids, total, query, owners, archived, children }: Props) {
  const [selected, setSelectedIds] = useState<Set<string>>(new Set());
  const [everything, setEverything] = useState(false);

  const setSelected = (next: Set<string>) => {
    setSelectedIds(next);
    setEverything(false);
  };
  const count = everything ? total : selected.size;
  const what = `${count} ${count === 1 ? (list === "companies" ? "company" : list.slice(0, -1)) : list}`;
  const selection: BulkSelection = everything ? { query } : { ids: [...selected] };
  const clearAfter = async (work: Promise<ActionResult>) => {
    const result = await work;
    if (result.ok) setSelected(new Set());
    return result;
  };

  return (
    <Selection value={{ ids, selected, setSelected }}>
      {children}
      {selected.size > 0 && (
        <div
          role="region"
          aria-label="Selected rows"
          className="sticky bottom-4 z-10 mt-4 flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 text-sm shadow-lg"
        >
          <span role="status" className="font-medium">
            {count} selected
          </span>
          {!everything && selected.size === ids.length && total > ids.length && (
            <Hint hint="Also select the matching rows on the other pages">
              <Button size="sm" variant="ghost" onClick={() => setEverything(true)}>
                Select all {total}
              </Button>
            </Hint>
          )}
          <span className="ml-auto flex flex-wrap gap-2">
            {owners && (
              <FormDialog
                title={`Reassign ${what}`}
                hint="Give the selected rows to someone else"
                submitLabel="Reassign"
                submitHint="Move them to the new owner"
                action={(formData) => clearAfter(bulkReassign(list, selection, formData))}
                trigger={
                  <Button size="sm" variant="outline">
                    Reassign
                  </Button>
                }
              >
                <SelectField name="ownerId" label="New owner" emptyLabel="Choose someone" options={owners} />
              </FormDialog>
            )}
            {(list === "contacts" || list === "companies") && (
              <FormDialog
                title={`Edit the tags of ${what}`}
                hint="Add tags to the selected rows, or take tags off them"
                submitLabel="Update tags"
                submitHint="Change the tags. Other tags they have are kept"
                action={(formData) => clearAfter(bulkTag(list, selection, formData))}
                trigger={
                  <Button size="sm" variant="outline">
                    Edit tags
                  </Button>
                }
              >
                <Field name="add" label="Tags to add" hint="Separate tags with commas" />
                <Field name="remove" label="Tags to remove" />
              </FormDialog>
            )}
            <ConfirmButton
              size="sm"
              variant="outline"
              title={`${archived ? "Restore" : "Archive"} ${what}?`}
              hint={
                archived
                  ? "Put the selected rows back in the active list"
                  : "Hide the selected rows from the active list"
              }
              description={
                archived
                  ? "They will be back in the active list."
                  : "You can restore them later from the archived list."
              }
              confirmLabel={archived ? "Restore" : "Archive"}
              action={() => clearAfter(bulkArchive(list, selection, !archived))}
            >
              {archived ? "Restore" : "Archive"}
            </ConfirmButton>
            <Hint hint="Deselect every row">
              <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                Clear
              </Button>
            </Hint>
          </span>
        </div>
      )}
    </Selection>
  );
}

export function SelectPage() {
  const { ids, selected, setSelected } = useContext(Selection);
  const all = ids.length > 0 && selected.size === ids.length;
  return (
    <Hint hint="Select every row on this page">
      <span className="inline-flex align-middle">
        <Checkbox
          aria-label="Select every row on this page"
          disabled={!ids.length}
          checked={all}
          onCheckedChange={() => setSelected(new Set(all ? [] : ids))}
        />
      </span>
    </Hint>
  );
}

export function SelectRow({ id, label }: { id: string; label: string }) {
  const { selected, setSelected } = useContext(Selection);
  return (
    <Hint hint="Select this row, to change several at once">
      <span className="inline-flex align-middle">
        <Checkbox
          aria-label={`Select ${label}`}
          checked={selected.has(id)}
          onCheckedChange={(on) => {
            const next = new Set(selected);
            if (on === true) next.add(id);
            else next.delete(id);
            setSelected(next);
          }}
        />
      </span>
    </Hint>
  );
}
