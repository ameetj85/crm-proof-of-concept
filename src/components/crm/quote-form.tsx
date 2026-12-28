"use client";

import { Printer, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Field, FormDialog, TextareaField } from "@/components/crm/form";
import { Hint } from "@/components/crm/hint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { formatCents, lineTotal } from "@/lib/quotes";
import type { ActionResult } from "@/types/crm";

export type ProductOption = { id: string; name: string; priceCents: number };
type Row = {
  key: number;
  productId: string | null;
  description: string;
  quantity: string;
  price: string;
  discount: string;
};
type SavedLine = {
  productId: string | null;
  description: string;
  quantity: number;
  priceCents: number;
  discount: number;
};

const blank = { productId: null, description: "", quantity: "1", price: "", discount: "0" };
const toRow = (l: SavedLine, key: number): Row => ({
  key,
  productId: l.productId,
  description: l.description,
  quantity: String(l.quantity),
  price: (l.priceCents / 100).toFixed(2),
  discount: String(l.discount),
});
const total = (r: Row) =>
  lineTotal({
    quantity: Number(r.quantity) || 0,
    priceCents: Math.round((Number(r.price) || 0) * 100),
    discount: Number(r.discount) || 0,
  });

/** The rows of a quote. They're sent as JSON in one hidden field; the server checks them again. */
function QuoteLines({ products, lines }: { products: ProductOption[]; lines?: SavedLine[] }) {
  const [rows, setRows] = useState<Row[]>(() => lines?.map(toRow) ?? [{ key: 0, ...blank }]);
  const set = (key: number, change: Partial<Row>) =>
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...change } : r)));
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-2 text-sm font-medium">Items</legend>
      <input type="hidden" name="lines" value={JSON.stringify(rows)} />
      {rows.map((r, i) => {
        const n = i + 1;
        return (
          <div
            key={r.key}
            role="group"
            aria-label={`Line ${n}`}
            className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2 rounded-lg border p-2"
          >
            {products.length > 0 && (
              <NativeSelect
                aria-label={`Product, line ${n}`}
                className="col-span-4 w-full"
                value={r.productId ?? ""}
                onChange={(e) => {
                  const product = products.find((p) => p.id === e.target.value);
                  set(r.key, {
                    productId: product?.id ?? null,
                    ...(product && {
                      description: product.name,
                      price: (product.priceCents / 100).toFixed(2),
                    }),
                  });
                }}
              >
                <NativeSelectOption value="">Not from the product list</NativeSelectOption>
                {products.map((p) => (
                  <NativeSelectOption key={p.id} value={p.id}>
                    {p.name} ({formatCents(p.priceCents)})
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            )}
            <Input
              aria-label={`Description, line ${n}`}
              placeholder="Description"
              className="col-span-4"
              value={r.description}
              onChange={(e) => set(r.key, { description: e.target.value })}
            />
            <label className="grid gap-1 self-end text-xs text-muted-foreground">
              Quantity
              <Input
                aria-label={`Quantity, line ${n}`}
                type="number"
                min={1}
                step={1}
                value={r.quantity}
                onChange={(e) => set(r.key, { quantity: e.target.value })}
              />
            </label>
            <label className="grid gap-1 self-end text-xs text-muted-foreground">
              Price each (USD)
              <Input
                aria-label={`Price, line ${n}`}
                type="number"
                min={0}
                step="0.01"
                value={r.price}
                onChange={(e) => set(r.key, { price: e.target.value })}
              />
            </label>
            <label className="grid gap-1 self-end text-xs text-muted-foreground">
              Discount (%)
              <Input
                aria-label={`Discount, line ${n}`}
                type="number"
                min={0}
                max={100}
                step={1}
                value={r.discount}
                onChange={(e) => set(r.key, { discount: e.target.value })}
              />
            </label>
            <div className="flex items-center gap-1 self-end">
              <span className="text-sm tabular-nums">{formatCents(total(r))}</span>
              <Hint hint="Take this line off the quote">
                <span className="inline-flex">
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Remove line ${n}`}
                    disabled={rows.length === 1}
                    onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}
                  >
                    <Trash2 />
                  </Button>
                </span>
              </Hint>
            </div>
          </div>
        );
      })}
      <div className="flex items-center justify-between text-sm">
        <Hint hint="Add another product or service">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              setRows((all) => [...all, { key: Math.max(...all.map((r) => r.key)) + 1, ...blank }])
            }
          >
            Add line
          </Button>
        </Hint>
        <span className="font-medium">Total {formatCents(rows.reduce((sum, r) => sum + total(r), 0))}</span>
      </div>
    </fieldset>
  );
}

export function QuoteDialog({
  title,
  hint,
  submitLabel,
  action,
  trigger,
  products,
  quote,
}: {
  title: string;
  hint: string;
  submitLabel?: string;
  action: (formData: FormData) => Promise<ActionResult>;
  trigger: ReactNode;
  products: ProductOption[];
  quote?: { validUntil: string; notes: string | null; lines: SavedLine[] };
}) {
  return (
    <FormDialog title={title} hint={hint} submitLabel={submitLabel} action={action} trigger={trigger}>
      <QuoteLines products={products} lines={quote?.lines} />
      <Field name="validUntil" label="Valid until" type="date" defaultValue={quote?.validUntil} />
      <TextareaField
        name="notes"
        label="Notes for the customer"
        hint="Payment terms, delivery or tax, for example"
        defaultValue={quote?.notes ?? ""}
      />
    </FormDialog>
  );
}

export function PrintButton() {
  return (
    <Hint hint="Print this quote. Choose Save as PDF as the printer to get a file you can send">
      <Button variant="outline" onClick={() => window.print()}>
        <Printer /> Print or save as PDF
      </Button>
    </Hint>
  );
}
