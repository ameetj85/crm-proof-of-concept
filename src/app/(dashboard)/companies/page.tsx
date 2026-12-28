import type { Metadata } from "next";
import Link from "next/link";
import { createCompany } from "@/actions/companies";
import { CompanyFields } from "@/components/crm/fields";
import { FormDialog } from "@/components/crm/form";
import { ImportButton } from "@/components/crm/import-button";
import {
  ARCHIVED_FILTER,
  ExportButton,
  FilterBar,
  PageHeader,
  Pagination,
  Tags,
} from "@/components/crm/page-parts";
import { SavedFilters, SortHead } from "@/components/crm/list-tools";
import { BulkList, SelectPage, SelectRow } from "@/components/crm/bulk";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { isRep, requireUser } from "@/lib/access";
import { customFields } from "@/lib/custom-fields";
import { companyWhere } from "@/lib/filters";
import { listQuery } from "@/lib/list-query";
import { prisma } from "@/lib/prisma";
import { customFilters, listParams, ownerOptions } from "@/lib/queries";
import { DEFAULT_SORT, companyOrder } from "@/lib/sort";

export const metadata: Metadata = { title: "Companies" };

export default async function CompaniesPage({ searchParams }: PageProps<"/companies">) {
  const user = await requireUser();
  const { get, custom, page, skip, take } = await listParams(searchParams);
  const [q, tag, owner, archived] = [get("q"), get("tag"), get("owner"), get("archived")];

  const where = companyWhere(user, get, custom);
  const [companies, total, tags, owners, fields, fieldFilters] = await Promise.all([
    prisma.company.findMany({
      where,
      orderBy: companyOrder(user, get("sort")),
      skip,
      take,
      include: { owner: { select: { name: true } }, tags: true },
    }),
    prisma.company.count({ where }),
    prisma.tag.findMany({
      where: { companies: { some: isRep(user) ? { ownerId: user.id } : {} } },
      orderBy: { name: "asc" },
    }),
    ownerOptions(user),
    customFields("company"),
    customFilters("company"),
  ]);
  const filters = { q, tag, owner, archived, sort: get("sort"), ...custom };

  const sorting = { path: "/companies", params: filters, fallback: DEFAULT_SORT.companies };
  const isFull = (c: { ownerId: string }) => !isRep(user) || c.ownerId === user.id;
  // Reps also see companies they can't change, which bulk actions leave out.
  const changeable = isRep(user)
    ? await prisma.company.count({ where: { AND: [where, { ownerId: user.id }] } })
    : total;

  return (
    <>
      <PageHeader title="Companies">
        <ImportButton entity="companies" />
        <ExportButton entity="companies" params={filters} />
        <FormDialog
          title="New company"
          hint="Add a company by hand"
          submitLabel="Create company"
          action={createCompany}
          trigger={<Button>New company</Button>}
        >
          <CompanyFields fields={fields} owners={owners} userId={user.id} />
        </FormDialog>
      </PageHeader>
      <FilterBar
        path="/companies"
        get={get}
        hidden={{ sort: get("sort") }}
        searchHint="Search by name, domain or industry"
        filters={[
          {
            name: "tag",
            label: "Tag",
            emptyLabel: "All tags",
            options: tags.map((t) => ({ value: t.name, label: t.name })),
          },
          ...(owners ? [{ name: "owner", label: "Owner", emptyLabel: "All owners", options: owners }] : []),
          ...fieldFilters,
          ARCHIVED_FILTER,
        ]}
      />
      <SavedFilters user={user} list="companies" params={filters} />
      <BulkList
        list="companies"
        ids={companies.filter(isFull).map((c) => c.id)}
        total={changeable}
        query={listQuery(filters)}
        owners={owners}
        archived={filters.archived !== ""}
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8">
                <SelectPage />
              </TableHead>
              <SortHead {...sorting} column="name" label="Name" />
              <SortHead {...sorting} column="domain" label="Domain" />
              <SortHead {...sorting} column="industry" label="Industry" />
              <TableHead>Tags</TableHead>
              {isRep(user) ? (
                <TableHead>Owner</TableHead>
              ) : (
                <SortHead {...sorting} column="owner" label="Owner" />
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {companies.map((c) => {
              const full = isFull(c);
              return (
                <TableRow key={c.id}>
                  <TableCell>{full && <SelectRow id={c.id} label={c.name} />}</TableCell>
                  <TableCell>
                    <Link href={`/companies/${c.id}`} className="font-medium hover:underline">
                      {c.name}
                    </Link>
                  </TableCell>
                  <TableCell>{c.domain ?? "—"}</TableCell>
                  <TableCell>{c.industry ?? "—"}</TableCell>
                  <TableCell>{full && <Tags tags={c.tags} />}</TableCell>
                  <TableCell>{full ? c.owner.name : "Another rep"}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </BulkList>
      <Pagination path="/companies" params={filters} page={page} total={total} />
    </>
  );
}
