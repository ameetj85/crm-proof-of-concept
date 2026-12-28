// Shared with the browser: no database access here.

type Line = { quantity: number; priceCents: number; discount: number };

export const lineTotal = (l: Line) => Math.round((l.quantity * l.priceCents * (100 - l.discount)) / 100);
export const quoteTotal = (lines: Line[]) => lines.reduce((sum, l) => sum + lineTotal(l), 0);
export const quoteName = (quote: { number: number }) => `Q-${quote.number}`;

const cents = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const formatCents = (value: number) => cents.format(value / 100);
