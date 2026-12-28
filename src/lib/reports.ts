import "server-only";
import { prisma } from "@/lib/prisma";

const DAY = 86_400_000;
const average = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

type Scope = { ownerId?: string };

/** `since` limits everything to stage entries, closes and activity from that date on. */
export async function pipelineReport(scope: Scope, since: Date) {
  const [stages, deals] = await Promise.all([
    prisma.pipelineStage.findMany({ orderBy: { position: "asc" } }),
    prisma.deal.findMany({
      where: { ...scope, stageEvents: { some: { enteredAt: { gte: since } } } },
      select: {
        value: true,
        createdAt: true,
        closedAt: true,
        stage: { select: { type: true } },
        stageEvents: { orderBy: { enteredAt: "asc" }, select: { stageId: true, enteredAt: true } },
      },
    }),
  ]);
  const byId = new Map(stages.map((s) => [s.id, s]));

  const conversion = stages
    .filter((s) => s.type === "open")
    .map((stage) => {
      let entered = 0;
      let advanced = 0;
      const days: number[] = [];
      for (const { stageEvents } of deals) {
        const visits = stageEvents.flatMap((e, i) =>
          e.stageId === stage.id && e.enteredAt >= since ? [i] : [],
        );
        if (!visits.length) continue;
        entered++; // a deal counts once, however often it came back
        const moved = stageEvents.slice(visits[0] + 1).some((e) => {
          const next = byId.get(e.stageId);
          return next && next.type !== "lost" && next.position > stage.position;
        });
        if (moved) advanced++;
        for (const i of visits) {
          const left = stageEvents[i + 1];
          if (left) days.push((left.enteredAt.getTime() - stageEvents[i].enteredAt.getTime()) / DAY);
        }
      }
      return {
        id: stage.id,
        name: stage.name,
        entered,
        advanced,
        rate: entered ? advanced / entered : null,
        days: average(days),
      };
    });

  const closed = deals.filter((d) => d.closedAt && d.closedAt >= since);
  const won = closed.filter((d) => d.stage.type === "won");
  return {
    conversion,
    revenue: won.reduce((sum, d) => sum + d.value, 0),
    won: won.length,
    winRate: closed.length ? won.length / closed.length : null,
    velocity: average(won.map((d) => (d.closedAt!.getTime() - d.createdAt.getTime()) / DAY)),
  };
}

export type ForecastRow = {
  key: string;
  label: string;
  open: number;
  weighted: number;
  won: number;
  target: number;
};

const monthKey = (date: Date) => date.toISOString().slice(0, 7);

/** The month `offset` months from now, as YYYY-MM. */
export function monthFromNow(offset: number, from = monthKey(new Date())) {
  const [year, month] = from.split("-").map(Number);
  return monthKey(new Date(Date.UTC(year, month - 1 + offset, 1)));
}

/** Open deals by expected close month, next to what's already won and the target. */
export async function forecastReport(scope: Scope, months = 6): Promise<ForecastRow[]> {
  const keys = Array.from({ length: months }, (_, i) => monthFromNow(i));
  const [open, won, targets] = await Promise.all([
    prisma.deal.findMany({
      where: { ...scope, archivedAt: null, stage: { type: "open" } },
      select: { value: true, closeDate: true, stage: { select: { probability: true } } },
    }),
    prisma.deal.findMany({
      where: { ...scope, stage: { type: "won" }, closedAt: { gte: new Date(`${keys[0]}-01T00:00:00Z`) } },
      select: { value: true, closedAt: true },
    }),
    prisma.salesTarget.findMany({
      where: { ...(scope.ownerId ? { userId: scope.ownerId } : {}), month: { in: keys } },
    }),
  ]);
  const name = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const row = (key: string, label: string, deals: typeof open): ForecastRow => ({
    key,
    label,
    open: deals.reduce((sum, d) => sum + d.value, 0),
    weighted: Math.round(deals.reduce((sum, d) => sum + (d.value * d.stage.probability) / 100, 0)),
    won: won.filter((d) => monthKey(d.closedAt!) === key).reduce((sum, d) => sum + d.value, 0),
    target: targets.filter((t) => t.month === key).reduce((sum, t) => sum + t.amount, 0),
  });
  const month = (d: (typeof open)[number]) => d.closeDate && monthKey(d.closeDate);
  const extra = [
    row(
      "past",
      "Earlier months, still open",
      open.filter((d) => month(d) && month(d)! < keys[0]),
    ),
    row(
      "later",
      "Later",
      open.filter((d) => month(d) && month(d)! > keys[months - 1]),
    ),
    row(
      "none",
      "No close date",
      open.filter((d) => !d.closeDate),
    ),
  ].filter((r) => r.open > 0);
  return [
    ...keys.map((key) =>
      row(
        key,
        name.format(new Date(`${key}-01T00:00:00Z`)),
        open.filter((d) => month(d) === key),
      ),
    ),
    ...extra,
  ];
}

/** What became of the leads that arrived in the period, by where they came from. */
export async function sourceReport(scope: Scope, since: Date) {
  const leads = await prisma.lead.findMany({
    where: { ...scope, createdAt: { gte: since } },
    select: {
      source: true,
      convertedAt: true,
      deal: { select: { value: true, stage: { select: { type: true } } } },
    },
  });
  const sources = new Map<
    string,
    { source: string; leads: number; converted: number; won: number; revenue: number }
  >();
  for (const { source, convertedAt, deal } of leads) {
    const key = source.toLowerCase();
    const row = sources.get(key) ?? { source, leads: 0, converted: 0, won: 0, revenue: 0 };
    row.leads++;
    if (convertedAt) row.converted++;
    if (deal?.stage.type === "won") {
      row.won++;
      row.revenue += deal.value;
    }
    sources.set(key, row);
  }
  return [...sources.values()].sort((a, b) => b.revenue - a.revenue || b.leads - a.leads);
}

export async function lostReport(scope: Scope, since: Date) {
  const rows = await prisma.deal.groupBy({
    by: ["lostReason"],
    where: { ...scope, stage: { type: "lost" }, closedAt: { gte: since } },
    _count: true,
    _sum: { value: true },
  });
  return rows
    .map((r) => ({ reason: r.lostReason ?? "Not recorded", count: r._count, value: r._sum.value ?? 0 }))
    .sort((a, b) => b.count - a.count);
}

export async function repReport(scope: Scope, since: Date) {
  const recent = { gte: since };
  const [users, open, closed, activities, tasks] = await Promise.all([
    prisma.user.findMany({
      where: scope.ownerId ? { id: scope.ownerId } : {},
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.deal.groupBy({
      by: ["ownerId"],
      where: { ...scope, archivedAt: null, stage: { type: "open" } },
      _sum: { value: true },
    }),
    prisma.deal.findMany({
      where: { ...scope, closedAt: recent },
      select: { ownerId: true, value: true, stage: { select: { type: true } } },
    }),
    prisma.activity.groupBy({
      by: ["ownerId", "type"],
      where: { ...scope, archivedAt: null, occurredAt: recent },
      _count: true,
    }),
    prisma.task.groupBy({
      by: ["ownerId"],
      where: { ...scope, completedAt: recent },
      _count: true,
    }),
  ]);
  return users
    .map(({ id, name }) => {
      const mine = closed.filter((d) => d.ownerId === id);
      const won = mine.filter((d) => d.stage.type === "won");
      const count = (type: string) =>
        activities.find((a) => a.ownerId === id && a.type === type)?._count ?? 0;
      return {
        id,
        name,
        open: open.find((o) => o.ownerId === id)?._sum.value ?? 0,
        revenue: won.reduce((sum, d) => sum + d.value, 0),
        won: won.length,
        lost: mine.length - won.length,
        winRate: mine.length ? won.length / mine.length : null,
        calls: count("call"),
        emails: count("email"),
        meetings: count("meeting"),
        tasks: tasks.find((t) => t.ownerId === id)?._count ?? 0,
      };
    })
    .filter(
      (r) => scope.ownerId || r.open || r.won || r.lost || r.calls || r.emails || r.meetings || r.tasks,
    );
}
