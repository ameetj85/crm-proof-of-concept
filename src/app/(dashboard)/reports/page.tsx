import type { Metadata } from "next";
import Form from "next/form";
import { Empty, PageHeader, Section } from "@/components/crm/page-parts";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { can, ownedBy, requireUser } from "@/lib/access";
import { formatMoney } from "@/lib/format";
import { listParams, ownerOptions } from "@/lib/queries";
import { pipelineReport, repReport } from "@/lib/reports";

export const metadata: Metadata = { title: "Reports" };

const RANGES = [
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "365", label: "Last 12 months" },
];

function daysAgo(days: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d;
}

const percent = (value: number | null) => (value === null ? "—" : `${Math.round(value * 100)}%`);
const days = (value: number | null) => (value === null ? "—" : `${value.toFixed(1)} days`);

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const user = await requireUser();
  const { get } = await listParams(searchParams);
  const range = RANGES.find((r) => r.value === get("range")) ?? RANGES[1];
  const since = daysAgo(Number(range.value));
  const team = await can(user, { report: ["team"] });
  // ownedBy comes last, so a rep can't widen their scope through the URL.
  const scope = { ...(get("owner") ? { ownerId: get("owner") } : {}), ...ownedBy(user) };
  const [owners, pipeline, reps] = await Promise.all([
    ownerOptions(user),
    pipelineReport(scope, since),
    repReport(scope, since),
  ]);

  const tiles = [
    { label: "Closed revenue", value: formatMoney(pipeline.revenue) },
    { label: "Deals won", value: String(pipeline.won) },
    { label: "Win rate", value: percent(pipeline.winRate) },
    { label: "Average time to win", value: days(pipeline.velocity) },
  ];

  return (
    <>
      <PageHeader title={team ? "Reports" : "My reports"}>
        <Form action="/reports" className="flex flex-wrap gap-2">
          <NativeSelect name="range" aria-label="Period" defaultValue={range.value}>
            {RANGES.map((r) => (
              <NativeSelectOption key={r.value} value={r.value}>
                {r.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {owners && (
            <NativeSelect name="owner" aria-label="Team member" defaultValue={get("owner")}>
              <NativeSelectOption value="">Whole team</NativeSelectOption>
              {owners.map((o) => (
                <NativeSelectOption key={o.value} value={o.value}>
                  {o.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
          <Button type="submit" variant="outline">
            Apply
          </Button>
        </Form>
      </PageHeader>
      <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-xl border p-4">
            <dt className="text-xs text-muted-foreground">{t.label}</dt>
            <dd className="mt-1 text-2xl font-semibold">{t.value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-6">
        <Section title="Conversion by stage">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Stage</TableHead>
                <TableHead className="text-right">Entered</TableHead>
                <TableHead className="text-right">Moved forward</TableHead>
                <TableHead className="w-1/3">
                  <span className="sr-only">Conversion bar</span>
                </TableHead>
                <TableHead className="text-right">Conversion</TableHead>
                <TableHead className="text-right">Average time in stage</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pipeline.conversion.map((s) => (
                <TableRow key={s.id} title={`${s.name}: ${s.advanced} of ${s.entered} deals moved forward`}>
                  <TableCell>{s.name}</TableCell>
                  <TableCell className="text-right tabular-nums">{s.entered}</TableCell>
                  <TableCell className="text-right tabular-nums">{s.advanced}</TableCell>
                  <TableCell>
                    <div
                      aria-hidden
                      className="h-4 rounded-r bg-[#2a78d6]"
                      style={{ width: `${(s.rate ?? 0) * 100}%` }}
                    />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{percent(s.rate)}</TableCell>
                  <TableCell className="text-right tabular-nums">{days(s.days)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="mt-3 text-xs text-muted-foreground">
            Deals still waiting in a stage count as entered. Time in stage only counts deals that left it.
          </p>
        </Section>
        <Section title={team ? "Rep performance" : "My activity"}>
          {reps.length === 0 && <Empty>No activity in this period.</Empty>}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                {[
                  "Open pipeline",
                  "Revenue",
                  "Won",
                  "Lost",
                  "Win rate",
                  "Calls",
                  "Emails",
                  "Meetings",
                  "Tasks done",
                ].map((h) => (
                  <TableHead key={h} className="text-right">
                    {h}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {reps.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.name}</TableCell>
                  {[
                    formatMoney(r.open),
                    formatMoney(r.revenue),
                    r.won,
                    r.lost,
                    percent(r.winRate),
                    r.calls,
                    r.emails,
                    r.meetings,
                    r.tasks,
                  ].map((value, i) => (
                    <TableCell key={i} className="text-right tabular-nums">
                      {value}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      </div>
    </>
  );
}
