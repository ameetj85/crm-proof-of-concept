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
