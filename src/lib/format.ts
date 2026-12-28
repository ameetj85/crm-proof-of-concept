const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

export const formatMoney = (value: number) => money.format(value);

/** For date-only fields, which are stored as UTC midnight. */
export const formatDay = (value: Date | null) => (value ? day.format(value) : "—");
export const toDateInput = (value?: Date | null) => value?.toISOString().slice(0, 10) ?? "";

export const startOfTodayUtc = () => new Date(new Date().toISOString().slice(0, 10));

/** Hover text for the archive/restore button that every record has. */
export const archiveHint = (kind: string, archived: boolean) =>
  archived
    ? `Put this ${kind} back in the active list`
    : `Hide this ${kind} from the active list. You can restore it later`;

export const fullName = (c: { firstName: string; lastName: string }) => `${c.firstName} ${c.lastName}`;
