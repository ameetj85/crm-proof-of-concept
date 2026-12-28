/** Lead scoring rules. Change the numbers here; run `npm run rescore` to apply them to old leads. */
const EVENT_POINTS: Record<string, number> = { form_submission: 10, email_open: 2, email_click: 5 };
const ACTIVITY_POINTS: Record<string, number> = { note: 0, email: 5, call: 10, meeting: 20 };
/** Mail scanners open messages automatically, so opens can only count for so much. */
const MAX_OPEN_POINTS = 10;
const SIZE_POINTS = [
  { from: 1000, points: 30 },
  { from: 200, points: 20 },
  { from: 50, points: 10 },
  { from: 1, points: 5 },
];

export type ScoreInput = {
  companySize: number | null;
  events: Record<string, number>;
  activities: Record<string, number>;
};

export function scoreBreakdown({ companySize, events, activities }: ScoreInput) {
  const rows: { label: string; points: number }[] = [];
  const size = SIZE_POINTS.find((s) => (companySize ?? 0) >= s.from);
  if (size) rows.push({ label: `Company size ${companySize}`, points: size.points });
  for (const [type, count] of Object.entries(events)) {
    const points = count * (EVENT_POINTS[type] ?? 0);
    rows.push({
      label: `${type.replace("_", " ")} × ${count}`,
      points: type === "email_open" ? Math.min(points, MAX_OPEN_POINTS) : points,
    });
  }
  for (const [type, count] of Object.entries(activities)) {
    rows.push({ label: `${type} × ${count}`, points: count * (ACTIVITY_POINTS[type] ?? 0) });
  }
  return rows.filter((r) => r.points > 0);
}

export const PRIORITY_HINT =
  "Points from company size, form and email engagement, and logged activity. Hot: 50 or more. Warm: 20 to 49. Cold: under 20";
export const priority = (score: number) => (score >= 50 ? "hot" : score >= 20 ? "warm" : "cold");
