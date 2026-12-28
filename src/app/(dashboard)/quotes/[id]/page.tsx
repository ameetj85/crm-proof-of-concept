import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteQuote, setQuoteArchived, setQuoteStatus, updateQuote } from "@/actions/quotes";
import { ActionButton, ConfirmButton } from "@/components/crm/action-buttons";
import { PageHeader } from "@/components/crm/page-parts";
import { PrintButton, QuoteDialog } from "@/components/crm/quote-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { can, isRep, ownedBy, requireUser } from "@/lib/access";
import { archiveHint, formatDay, fullName, toDateInput } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { formatCents, lineTotal, quoteName, quoteTotal } from "@/lib/quotes";

export const metadata: Metadata = { title: "Quote" };

const NEXT = {
  draft: [["sent", "Mark as sent", "Record that the customer has it. It can't be edited after this"]],
  sent: [
    ["accepted", "Accepted", "The customer said yes. The deal's value becomes this total"],
    ["declined", "Declined", "The customer said no"],
    ["draft", "Back to draft", "Make changes to this quote"],
  ],
  accepted: [["sent", "Undo accepted", "Go back to waiting for an answer. The deal's value stays"]],
  declined: [["draft", "Back to draft", "Make changes and send it again"]],
} as Record<string, [status: string, label: string, hint: string][]>;

export default async function QuotePage({ params }: PageProps<"/quotes/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const quote = await prisma.quote.findFirst({
    where: { id, deal: ownedBy(user) },
    include: {
      lines: { orderBy: { position: "asc" } },
      deal: { include: { contact: true, company: { select: { name: true } } } },
    },
  });
  if (!quote) notFound();
  const [canDelete, products] = await Promise.all([
    can(user, { quote: ["delete"] }),
    prisma.product.findMany({
      where: { OR: [{ archivedAt: null }, { lines: { some: { quoteId: id } } }] },
      orderBy: { name: "asc" },
      select: { id: true, name: true, priceCents: true },
    }),
  ]);
  const { deal } = quote;
  // The linked contact may belong to another rep, whose contacts are private.
  const contact = deal.contact && (!isRep(user) || deal.contact.ownerId === user.id) ? deal.contact : null;
  const seller = process.env.COMPANY_NAME;

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title={`Quote ${quoteName(quote)}`}
          badge={
            <>
              <Badge variant="outline">{quote.status}</Badge>
              {quote.archivedAt && <Badge variant="secondary">Archived</Badge>}
            </>
          }
        >
          <PrintButton />
          {NEXT[quote.status].map(([status, label, hint]) => (
            <ActionButton
              key={status}
              variant="outline"
              hint={hint}
              action={setQuoteStatus.bind(null, id, status)}
            >
              {label}
            </ActionButton>
          ))}
          {quote.status === "draft" && (
            <QuoteDialog
              title="Edit quote"
              hint="Change the items, dates or notes"
              action={updateQuote.bind(null, id)}
              trigger={<Button variant="outline">Edit</Button>}
              products={products}
              quote={{ validUntil: toDateInput(quote.validUntil), notes: quote.notes, lines: quote.lines }}
            />
          )}
          <ActionButton
            variant="outline"
            hint={archiveHint("quote", quote.archivedAt !== null)}
            action={setQuoteArchived.bind(null, id, !quote.archivedAt)}
          >
            {quote.archivedAt ? "Restore" : "Archive"}
          </ActionButton>
          {canDelete && (
            <ConfirmButton
              variant="destructive"
              hint="Delete this quote for good"
              title={`Delete ${quoteName(quote)}?`}
              description="The deal is kept. This can't be undone."
              confirmLabel="Delete quote"
              action={deleteQuote.bind(null, id)}
            >
              Delete
            </ConfirmButton>
          )}
        </PageHeader>
        <p className="mb-4 text-sm">
          For{" "}
          <Link href={`/deals/${deal.id}`} className="font-medium underline">
            {deal.title}
          </Link>
        </p>
      </div>
      {/* Always dark on white, like the paper it's printed on. */}
      <article
        aria-label="Quote document"
        className="max-w-3xl rounded-xl border bg-white p-8 text-sm text-black shadow-sm print:max-w-none print:border-0 print:p-0 print:shadow-none"
      >
        <div className="flex flex-wrap justify-between gap-6">
          <div>
            {seller && <p className="text-lg font-semibold">{seller}</p>}
            <p className="whitespace-pre-line text-neutral-600">
              {process.env.COMPANY_ADDRESS?.replaceAll("\\n", "\n")}
            </p>
          </div>
          <div className="text-right">
            <p className="text-lg font-semibold">Quote {quoteName(quote)}</p>
            <p className="text-neutral-600">Date: {formatDay(quote.createdAt)}</p>
            {quote.validUntil && (
              <p className="text-neutral-600">Valid until: {formatDay(quote.validUntil)}</p>
            )}
          </div>
        </div>
        {(contact || deal.company) && (
          <div className="mt-6">
            <p className="text-neutral-600">Prepared for</p>
            {contact && <p className="font-medium">{fullName(contact)}</p>}
            {deal.company && <p>{deal.company.name}</p>}
          </div>
        )}
        <table className="mt-6 w-full">
          <thead>
            <tr className="border-b border-neutral-400 text-left">
              <th className="py-2 font-medium">Item</th>
              <th className="py-2 text-right font-medium">Quantity</th>
              <th className="py-2 text-right font-medium">Price</th>
              <th className="py-2 text-right font-medium">Discount</th>
              <th className="py-2 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody>
            {quote.lines.map((l) => (
              <tr key={l.id} className="border-b border-neutral-200">
                <td className="py-2">{l.description}</td>
                <td className="py-2 text-right tabular-nums">{l.quantity}</td>
                <td className="py-2 text-right tabular-nums">{formatCents(l.priceCents)}</td>
                <td className="py-2 text-right tabular-nums">{l.discount ? `${l.discount}%` : "—"}</td>
                <td className="py-2 text-right tabular-nums">{formatCents(lineTotal(l))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th colSpan={4} className="py-3 text-right font-semibold">
                Total (USD)
              </th>
              <td className="py-3 text-right font-semibold tabular-nums">
                {formatCents(quoteTotal(quote.lines))}
              </td>
            </tr>
          </tfoot>
        </table>
        {quote.notes && <p className="mt-6 whitespace-pre-wrap">{quote.notes}</p>}
        <p className="mt-6 text-neutral-600">Prepared by {quote.createdBy}</p>
      </article>
    </>
  );
}
