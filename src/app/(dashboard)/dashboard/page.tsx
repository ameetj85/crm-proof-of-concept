import type { Metadata } from "next";
import Link from "next/link";
import { Empty, PageHeader, Section, StatTiles } from "@/components/crm/page-parts";
import { Hint, HintedLabel } from "@/components/crm/hint";
import { TaskList } from "@/components/crm/task-list";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { isRep, ownedBy, requireUser } from "@/lib/access";
import { formatMoney } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { STALLED_DAYS, stalledReason, stalledWhere } from "@/lib/stalled";
import { ownerOptions } from "@/lib/queries";

export const metadata: Metadata = { title: "Dashboard" };

const WINDOW_DAYS = 90;

function windowStart() {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - WINDOW_DAYS);
  return d;
}

export default async function DashboardPage() {
  const user = await requireUser();
  const mine = ownedBy(user);
  const [stages, byStage, closed, owners, stalled, stalledCount] = await Promise.all([
    prisma.pipelineStage.findMany({ orderBy: { position: "asc" } }),
    prisma.deal.groupBy({
      by: ["stageId"],
      where: { archivedAt: null, ...mine },
      _sum: { value: true },
      _count: true,
    }),
    // Archived deals still count here: archiving a won deal doesn't undo the revenue.
    prisma.deal.findMany({
      where: { closedAt: { gte: windowStart() }, ...mine },
      select: { value: true, stage: { select: { type: true } } },
    }),
    ownerOptions(user),
    prisma.deal.findMany({
      where: { AND: [mine, stalledWhere()] },
      orderBy: { value: "desc" },
      take: 6,
      include: { owner: { select: { name: true } } },
    }),
    prisma.deal.count({ where: { AND: [mine, stalledWhere()] } }),
  ]);

  const open = stages
    .filter((s) => s.type === "open")
    .map((s) => {
      const group = byStage.find((g) => g.stageId === s.id);
      return { ...s, value: group?._sum.value ?? 0, count: group?._count ?? 0 };
    });
  const pipeline = open.reduce((sum, s) => sum + s.value, 0);
  const forecast = open.reduce((sum, s) => sum + (s.value * s.probability) / 100, 0);
  const won = closed.filter((d) => d.stage.type === "won");
  const max = Math.max(1, ...open.map((s) => s.value));

  const tiles = [
    {
      label: "Open pipeline",
      value: formatMoney(pipeline),
      hint: "Total value of deals that are still open",
    },
    {
      label: "Weighted forecast",
      value: formatMoney(forecast),
      hint: "Open deals, each multiplied by its stage's win probability",
    },
    {
      label: `Won, last ${WINDOW_DAYS} days`,
      value: formatMoney(won.reduce((s, d) => s + d.value, 0)),
      hint: "Total value of deals won in this period",
    },
    {
      label: `Win rate, last ${WINDOW_DAYS} days`,
      value: closed.length ? `${Math.round((won.length / closed.length) * 100)}%` : "—",
      hint: "Deals won as a share of all deals closed, won or lost",
    },
  ];

  return (
    <>
      <PageHeader title={isRep(user) ? "My dashboard" : "Team dashboard"} />
      <StatTiles tiles={tiles} />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Section title="Open pipeline by stage">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Stage</TableHead>
                <TableHead className="w-1/2">
                  <span className="sr-only">Share of largest stage</span>
                </TableHead>
                <TableHead className="text-right">Value</TableHead>
                <TableHead className="text-right">Deals</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {open.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>
                    <HintedLabel label={s.name} hint={`${s.probability}% win probability`} />
                  </TableCell>
                  <TableCell>
                    <div
                      aria-hidden
                      className="h-4 rounded-r bg-gradient-brand"
                      style={{ width: `${(s.value / max) * 100}%` }}
                    />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(s.value)}</TableCell>
                  <TableCell className="text-right tabular-nums">{s.count}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
        <Section
          title="Deals needing attention"
          action={
            stalledCount > stalled.length && (
              <Hint hint="Open the full list of these deals">
                <Link href="/deals?view=list&stalled=1" className="text-sm underline">
                  See all {stalledCount}
                </Link>
              </Hint>
            )
          }
        >
          {!stalled.length && (
            <Empty>None. No open deal is past its close date or quiet for {STALLED_DAYS} days.</Empty>
          )}
          <ul className="grid gap-2 text-sm">
            {stalled.map((d) => (
              <li key={d.id} className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <Link href={`/deals/${d.id}`} className="font-medium hover:underline">
                    {d.title}
                  </Link>
                  <span className="block text-xs text-muted-foreground">
                    {[stalledReason(d), !isRep(user) && d.owner.name].filter(Boolean).join(" · ")}
                  </span>
                </div>
                <span className="tabular-nums">{formatMoney(d.value)}</span>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="My next tasks">
          <TaskList user={user} owners={owners} where={{ completedAt: null, ownerId: user.id }} take={8} />
        </Section>
      </div>
    </>
  );
}
