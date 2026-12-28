"use server";

import { z } from "zod";
import { parseForm, runAction } from "@/lib/action";
import { ActionError, authorize, ownedBy, type CurrentUser } from "@/lib/access";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { formatCents, quoteName, quoteTotal } from "@/lib/quotes";
import { productSchema, QUOTE_STATUSES, quoteLinesSchema, quoteSchema } from "@/types/crm";

export async function saveProduct(id: string | null, formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ product: ["manage"] });
    const data = parseForm(productSchema, formData);
    await prisma.$transaction(async (tx) => {
      const product = id
        ? await tx.product.update({ where: { id: String(id) }, data })
        : await tx.product.create({ data });
      const verb = id ? "update" : "create";
      await audit(tx, user, `product.${verb}`, product.id, `${verb} product ${product.name}`);
    });
    return { message: id ? "Product saved" : "Product created" };
  });
}

export async function setProductArchived(id: string, archived: boolean) {
  return runAction(async () => {
    const user = await authorize({ product: ["manage"] });
    await prisma.$transaction(async (tx) => {
      const product = await tx.product.update({
        where: { id: String(id) },
        data: { archivedAt: archived ? new Date() : null },
      });
      const verb = archived ? "archive" : "restore";
      await audit(tx, user, `product.${verb}`, product.id, `${verb} product ${product.name}`);
    });
    return { message: archived ? "Product archived" : "Product restored" };
  });
}

/** The rows are edited in the browser and arrive as JSON in one field. */
async function readQuote(formData: FormData) {
  const data = parseForm(quoteSchema, formData);
  let json: unknown = null;
  try {
    json = JSON.parse(String(formData.get("lines")));
  } catch {}
  const lines = quoteLinesSchema.safeParse(json);
  if (!lines.success) {
    const { path, message } = lines.error.issues[0];
    throw new ActionError(typeof path[0] === "number" ? `Line ${path[0] + 1}: ${message}` : message);
  }
  const ids = lines.data.flatMap((l) => (l.productId ? [l.productId] : []));
  const known = new Set(
    (await prisma.product.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((p) => p.id),
  );
  return {
    data,
    lines: lines.data.map((l, position) => ({
      ...l,
      position,
      productId: l.productId && known.has(l.productId) ? l.productId : null,
    })),
  };
}

async function load(user: CurrentUser, id: string) {
  const quote = await prisma.quote.findFirst({
    where: { id: String(id), deal: ownedBy(user) },
    include: { lines: true, deal: { include: { stage: true } } },
  });
  if (!quote) throw new ActionError("Quote not found.");
  return quote;
}

export async function createQuote(dealId: string, formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ quote: ["create"] });
    const deal = await prisma.deal.findFirst({ where: { id: String(dealId), ...ownedBy(user) } });
    if (!deal) throw new ActionError("Deal not found.");
    const { data, lines } = await readQuote(formData);
    const id = await prisma.$transaction(async (tx) => {
      const last = await tx.quote.aggregate({ _max: { number: true } });
      const quote = await tx.quote.create({
        data: {
          ...data,
          number: (last._max.number ?? 1000) + 1,
          dealId: deal.id,
          createdBy: user.name,
          lines: { create: lines },
        },
      });
      await audit(tx, user, "quote.create", quote.id, `Created ${quoteName(quote)} for ${deal.title}`);
      return quote.id;
    });
    return { message: "Quote created", redirectTo: `/quotes/${id}` };
  });
}

export async function updateQuote(id: string, formData: FormData) {
  return runAction(async () => {
    const user = await authorize({ quote: ["update"] });
    const before = await load(user, id);
    if (before.status !== "draft") throw new ActionError("Only drafts can be changed.");
    const { data, lines } = await readQuote(formData);
    await prisma.$transaction(async (tx) => {
      await tx.quoteLine.deleteMany({ where: { quoteId: before.id } });
      await tx.quote.update({ where: { id: before.id }, data: { ...data, lines: { create: lines } } });
      await audit(tx, user, "quote.update", before.id, `Updated ${quoteName(before)}`);
    });
    return { message: "Quote saved" };
  });
}

/** Accepting a quote makes its total the value of the deal, as long as the deal is still open. */
export async function setQuoteStatus(id: string, status: string) {
  return runAction(async () => {
    const user = await authorize({ quote: ["update"], deal: ["update"] });
    const next = z.enum(QUOTE_STATUSES).safeParse(status);
    if (!next.success) throw new ActionError("Unknown status.");
    const quote = await load(user, id);
    const total = quoteTotal(quote.lines);
    const value = Math.round(total / 100);
    const setsValue = next.data === "accepted" && quote.deal.stage.type === "open";
    await prisma.$transaction(async (tx) => {
      await tx.quote.update({ where: { id: quote.id }, data: { status: next.data } });
      await audit(tx, user, "quote.status", quote.id, `${quoteName(quote)}: ${quote.status} → ${next.data}`);
      if (setsValue && value !== quote.deal.value) {
        await tx.deal.update({ where: { id: quote.dealId }, data: { value } });
        await audit(
          tx,
          user,
          "deal.update",
          quote.dealId,
          `${quote.deal.title}: value set to ${formatCents(value * 100)} from ${quoteName(quote)}`,
        );
      }
    });
    return {
      message: setsValue ? "Quote accepted. The deal's value now matches it" : `Quote marked as ${next.data}`,
    };
  });
}

export async function setQuoteArchived(id: string, archived: boolean) {
  return runAction(async () => {
    const user = await authorize({ quote: ["update"] });
    const quote = await load(user, id);
    const verb = archived ? "archive" : "restore";
    await prisma.$transaction(async (tx) => {
      await tx.quote.update({
        where: { id: quote.id },
        data: { archivedAt: archived ? new Date() : null },
      });
      await audit(tx, user, `quote.${verb}`, quote.id, `${verb} ${quoteName(quote)}`);
    });
    return { message: archived ? "Quote archived" : "Quote restored" };
  });
}

export async function deleteQuote(id: string) {
  return runAction(async () => {
    const user = await authorize({ quote: ["delete"] });
    const quote = await load(user, id);
    await prisma.$transaction(async (tx) => {
      await tx.quote.delete({ where: { id: quote.id } });
      await audit(tx, user, "quote.delete", quote.id, `Deleted ${quoteName(quote)}`);
    });
    return { message: "Quote deleted", redirectTo: `/deals/${quote.dealId}` };
  });
}
