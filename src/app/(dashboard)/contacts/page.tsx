import type { Metadata } from "next";
import Link from "next/link";
import { createContact } from "@/actions/contacts";
import { ContactFields } from "@/components/crm/fields";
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
import { Hint } from "@/components/crm/hint";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ownedBy, requireUser } from "@/lib/access";
import { customFields } from "@/lib/custom-fields";
import { contactWhere } from "@/lib/filters";
import { fullName } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { companyOptions, customFilters, listParams, ownerOptions } from "@/lib/queries";

export const metadata: Metadata = { title: "Contacts" };

export default async function ContactsPage({ searchParams }: PageProps<"/contacts">) {
  const user = await requireUser();
  const { get, custom, page, skip, take } = await listParams(searchParams);
  const [q, tag, company, owner, archived] = [
    get("q"),
    get("tag"),
    get("company"),
    get("owner"),
    get("archived"),
  ];

  const where = contactWhere(user, get, custom);
  const [contacts, total, tags, companies, owners, fields, fieldFilters] = await Promise.all([
    prisma.contact.findMany({
      where,
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      skip,
      take,
      include: { company: true, owner: { select: { name: true } }, tags: true },
    }),
    prisma.contact.count({ where }),
    prisma.tag.findMany({ where: { contacts: { some: ownedBy(user) } }, orderBy: { name: "asc" } }),
    companyOptions(user),
    ownerOptions(user),
    customFields("contact"),
    customFilters("contact"),
  ]);
  const filters = { q, tag, company, owner, archived, ...custom };

  return (
    <>
      <PageHeader title="Contacts">
        <Hint hint="List contacts that share an email or phone number, so you can merge them">
          <Button variant="outline" asChild>
            <Link href="/contacts/duplicates">Find duplicates</Link>
          </Button>
        </Hint>
        <ImportButton entity="contacts" />
        <ExportButton entity="contacts" params={filters} />
        <FormDialog
          title="New contact"
          hint="Add a person by hand"
          submitLabel="Create contact"
          action={createContact}
          trigger={<Button>New contact</Button>}
        >
          <ContactFields fields={fields} companies={companies} owners={owners} userId={user.id} />
        </FormDialog>
      </PageHeader>
      <FilterBar
        path="/contacts"
        get={get}
        searchHint="Search by name, email or phone"
        filters={[
          { name: "company", label: "Company", emptyLabel: "All companies", options: companies },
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
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Company</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Phone</TableHead>
            <TableHead>Tags</TableHead>
            <TableHead>Owner</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {contacts.map((c) => (
            <TableRow key={c.id}>
              <TableCell>
                <Link href={`/contacts/${c.id}`} className="font-medium hover:underline">
                  {fullName(c)}
                </Link>
              </TableCell>
              <TableCell>{c.company?.name ?? "—"}</TableCell>
              <TableCell>{c.email ?? "—"}</TableCell>
              <TableCell>{c.phone ?? "—"}</TableCell>
              <TableCell>
                <Tags tags={c.tags} />
              </TableCell>
              <TableCell>{c.owner.name}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Pagination path="/contacts" params={filters} page={page} total={total} />
    </>
  );
}
