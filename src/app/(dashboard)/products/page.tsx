import type { Metadata } from "next";
import { saveProduct, setProductArchived } from "@/actions/quotes";
import { ActionButton } from "@/components/crm/action-buttons";
import { Field, FormDialog, TextareaField } from "@/components/crm/form";
import { ARCHIVED_FILTER, FilterBar, PageHeader, Pagination } from "@/components/crm/page-parts";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Product } from "@/generated/prisma/client";
import { can, requireUser } from "@/lib/access";
import { archiveHint } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { listParams } from "@/lib/queries";
import { formatCents } from "@/lib/quotes";

export const metadata: Metadata = { title: "Products" };

function ProductFields({ product }: { product?: Product }) {
  return (
    <>
      <Field name="name" label="Name" defaultValue={product?.name} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          name="price"
          label="Price (USD)"
          type="number"
          min={0}
          step="0.01"
          defaultValue={product && (product.priceCents / 100).toFixed(2)}
        />
        <Field name="sku" label="Product code (optional)" defaultValue={product?.sku ?? ""} />
      </div>
      <TextareaField
        name="description"
        label="Description (optional)"
        defaultValue={product?.description ?? ""}
      />
    </>
  );
}

/** Everyone sees the price list, because everyone writes quotes. Managers and admins edit it. */
export default async function ProductsPage({ searchParams }: PageProps<"/products">) {
  const user = await requireUser();
  const { get, page, skip, take } = await listParams(searchParams);
  const filters = { q: get("q"), archived: get("archived") };
  const where = {
    archivedAt: filters.archived ? { not: null } : null,
    ...(filters.q ? { OR: [{ name: { contains: filters.q } }, { sku: { contains: filters.q } }] } : {}),
  };
  const [canManage, total, products] = await Promise.all([
    can(user, { product: ["manage"] }),
    prisma.product.count({ where }),
    prisma.product.findMany({ where, orderBy: [{ name: "asc" }, { id: "asc" }], skip, take }),
  ]);
  return (
    <>
      <PageHeader title="Products">
        {canManage && (
          <FormDialog
            title="New product"
            hint="Add something you sell, to pick from when writing quotes"
            submitLabel="Create product"
            action={saveProduct.bind(null, null)}
            trigger={<Button>New product</Button>}
          >
            <ProductFields />
          </FormDialog>
        )}
      </PageHeader>
      <FilterBar
        path="/products"
        get={get}
        searchHint="Search by name or product code"
        filters={[ARCHIVED_FILTER]}
      />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Code</TableHead>
            <TableHead>Description</TableHead>
            <TableHead className="text-right">Price</TableHead>
            {canManage && (
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {products.map((p) => (
            <TableRow key={p.id}>
              <TableCell className="font-medium">{p.name}</TableCell>
              <TableCell>{p.sku ?? "—"}</TableCell>
              <TableCell className="max-w-80 truncate">{p.description ?? "—"}</TableCell>
              <TableCell className="text-right tabular-nums">{formatCents(p.priceCents)}</TableCell>
              {canManage && (
                <TableCell className="text-right">
                  <FormDialog
                    title="Edit product"
                    hint="Change this product. Quotes already written keep their prices"
                    action={saveProduct.bind(null, p.id)}
                    trigger={
                      <Button size="sm" variant="ghost" aria-label={`Edit ${p.name}`}>
                        Edit
                      </Button>
                    }
                  >
                    <ProductFields product={p} />
                  </FormDialog>
                  <ActionButton
                    size="sm"
                    variant="ghost"
                    aria-label={`${p.archivedAt ? "Restore" : "Archive"} ${p.name}`}
                    hint={archiveHint("product", p.archivedAt !== null)}
                    action={setProductArchived.bind(null, p.id, !p.archivedAt)}
                  >
                    {p.archivedAt ? "Restore" : "Archive"}
                  </ActionButton>
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Pagination path="/products" params={filters} page={page} total={total} />
    </>
  );
}
