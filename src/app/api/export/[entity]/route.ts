import type { NextRequest } from "next/server";
import { isRep, requireUser } from "@/lib/access";
import { audit } from "@/lib/audit";
import { toCsv } from "@/lib/csv";
import { customFields, toCustomValues, type Entity } from "@/lib/custom-fields";
import { companyWhere, contactWhere, dealWhere, leadWhere } from "@/lib/filters";
import { prisma } from "@/lib/prisma";
import { companyOrder, contactOrder, dealOrder, leadOrder } from "@/lib/sort";

const owner = { select: { name: true } } as const;

/** Downloads a list as CSV, with the same filters and access rules as the page. */
export async function GET(request: NextRequest, { params }: RouteContext<"/api/export/[entity]">) {
  const user = await requireUser();
  const { entity } = await params;
  const query = Object.fromEntries(request.nextUrl.searchParams);
  const get = (key: string) => query[key]?.trim() ?? "";
  const fieldsFor = async (e: Entity) => {
    const fields = await customFields(e);
    return {
      labels: fields.map((f) => f.label),
      values: (rows: { fieldId: string; value: string }[]) => {
        const values = toCustomValues(rows);
        return fields.map((f) => values.get(f.id));
      },
    };
  };
  const tagList = (tags: { name: string }[]) => tags.map((t) => t.name).join(", ");

  let columns: string[];
  let rows: unknown[][];
  if (entity === "contacts") {
    const custom = await fieldsFor("contact");
    columns = [
      "First name",
      "Last name",
      "Email",
      "Phone",
      "Job title",
      "Company",
      "Tags",
      "Consent",
      "Owner",
      ...custom.labels,
    ];
    rows = (
      await prisma.contact.findMany({
        where: contactWhere(user, get, query),
        orderBy: contactOrder(get("sort")),
        include: { company: true, tags: true, owner, customValues: true },
      })
    ).map((c) => [
      c.firstName,
      c.lastName,
      c.email,
      c.phone,
      c.role,
      c.company?.name,
      tagList(c.tags),
      c.consent,
      c.owner.name,
      ...custom.values(c.customValues),
    ]);
  } else if (entity === "companies") {
    const custom = await fieldsFor("company");
    columns = ["Name", "Domain", "Industry", "Tags", "Owner", ...custom.labels];
    rows = (
      await prisma.company.findMany({
        where: companyWhere(user, get, query),
        orderBy: companyOrder(user, get("sort")),
        include: { tags: true, owner, customValues: true },
      })
    ).map((c) => [
      c.name,
      c.domain,
      c.industry,
      // Reps only get the basics of a company someone else owns.
      ...(isRep(user) && c.ownerId !== user.id
        ? []
        : [tagList(c.tags), c.owner.name, ...custom.values(c.customValues)]),
    ]);
  } else if (entity === "deals") {
    const custom = await fieldsFor("deal");
    columns = [
      "Title",
      "Value",
      "Stage",
      "Expected close",
      "Closed",
      "Lost because",
      "Company",
      "Owner",
      ...custom.labels,
    ];
    rows = (
      await prisma.deal.findMany({
        where: dealWhere(user, get, query),
        orderBy: dealOrder(get("sort")),
        include: { stage: true, company: true, owner, customValues: true },
      })
    ).map((d) => [
      d.title,
      d.value,
      d.stage.name,
      d.closeDate,
      d.closedAt,
      d.lostReason,
      d.company?.name,
      d.owner.name,
      ...custom.values(d.customValues),
    ]);
  } else if (entity === "leads") {
    const custom = await fieldsFor("lead");
    columns = [
      "First name",
      "Last name",
      "Email",
      "Phone",
      "Company",
      "Job title",
      "Company size",
      "Territory",
      "Source",
      "Status",
      "Score",
      "Consent",
      "Owner",
      ...custom.labels,
    ];
    rows = (
      await prisma.lead.findMany({
        where: leadWhere(user, get, query),
        orderBy: leadOrder(get("sort")),
        include: { owner, customValues: true },
      })
    ).map((l) => [
      l.firstName,
      l.lastName,
      l.email,
      l.phone,
      l.companyName,
      l.jobTitle,
      l.companySize,
      l.territory,
      l.source,
      l.status,
      l.score,
      l.consent,
      l.owner.name,
      ...custom.values(l.customValues),
    ]);
  } else {
    return new Response("Not found", { status: 404 });
  }

  await audit(prisma, user, "export.create", entity, `Exported ${rows.length} ${entity}`);
  return new Response(toCsv(columns, rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${entity}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
