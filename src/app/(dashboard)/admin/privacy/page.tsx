import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { erase } from "@/actions/privacy";
import { ConfirmButton } from "@/components/crm/action-buttons";
import { Hint } from "@/components/crm/hint";
import { Empty, PageHeader, Section } from "@/components/crm/page-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requirePagePermission } from "@/lib/access";
import { fullName } from "@/lib/format";
import { listQuery } from "@/lib/list-query";
import { prisma } from "@/lib/prisma";
import { findPerson, linkedDeals } from "@/lib/privacy";
import { listParams } from "@/lib/queries";

export const metadata: Metadata = { title: "Privacy" };

export default async function PrivacyPage({ searchParams }: PageProps<"/admin/privacy">) {
  await requirePagePermission({ privacy: ["export", "erase"] });
  const { get } = await listParams(searchParams);
  const [email, contactId, leadId] = [get("email"), get("contact"), get("lead")];
  const asked = Boolean(email || contactId || leadId);
  const person = await findPerson(prisma, { email, contactId, leadId });
  const deals = asked ? await linkedDeals(prisma, person) : [];
  const found = person.contacts.length + person.leads.length > 0;
  return (
    <>
      <PageHeader title="Privacy" />
      <p className="mb-4 max-w-2xl text-sm text-muted-foreground">
        When someone asks what you hold about them, or asks you to delete it, find them here by email address.
        For someone without one, open their contact or lead and choose Privacy.
      </p>
      <Form action="/admin/privacy" className="mb-6 flex flex-wrap gap-2">
        <Hint hint="The address of the person who asked">
          <Input
            name="email"
            type="search"
            placeholder="person@example.com"
            aria-label="Email address"
            defaultValue={email}
            className="w-72"
          />
        </Hint>
        <Hint hint="Look for contacts and leads with this address">
          <Button type="submit" variant="outline">
            Find
          </Button>
        </Hint>
      </Form>
      {asked && !found && <Empty>Nobody was found.</Empty>}
      {found && (
        <div className="grid max-w-3xl gap-6">
          <Section title="Records about this person">
            <p className="mb-3 text-sm text-muted-foreground">
              Check that these are all the same person. An address shared by several people finds all of them.
            </p>
            <ul className="grid gap-2 text-sm">
              {[
                ...person.contacts.map((c) => ({ ...c, kind: "Contact", href: `/contacts/${c.id}` })),
                ...person.leads.map((l) => ({ ...l, kind: "Lead", href: `/leads/${l.id}` })),
              ].map((r) => (
                <li key={r.id}>
                  <Link href={r.href} className="font-medium hover:underline">
                    {fullName(r)}
                  </Link>{" "}
                  <span className="text-muted-foreground">
                    {[r.kind, r.email, r.archivedAt && "archived"].filter(Boolean).join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <Hint hint="Download their details, activities, tasks and enquiries as a file to give them">
                <Button variant="outline" asChild>
                  <a href={`/api/privacy?${listQuery({ email, contact: contactId, lead: leadId })}`} download>
                    Export their data
                  </a>
                </Button>
              </Hint>
              <ConfirmButton
                variant="destructive"
                hint="Delete everything listed here for good"
                title="Erase this person?"
                description={`${person.contacts.length} contact(s) and ${person.leads.length} lead(s) are deleted, with their activities, tasks and files. This can't be undone.`}
                confirmLabel="Erase"
                action={erase.bind(null, { email, contactId, leadId })}
              >
                Erase this person
              </ConfirmButton>
            </div>
          </Section>
          <Section title="What erasing doesn't cover">
            <ul className="grid list-disc gap-2 pl-5 text-sm">
              {deals.length > 0 && (
                <li>
                  Deals are kept, for your sales figures. Check their titles, notes, files and quotes for
                  personal details:{" "}
                  {deals.map((d, i) => (
                    <span key={d.id}>
                      {i > 0 && ", "}
                      <Link href={`/deals/${d.id}`} className="underline">
                        {d.title}
                      </Link>
                    </span>
                  ))}
                </li>
              )}
              <li>
                Backups made before now still contain them, until those are replaced by newer ones. If you
                restore one, erase the person again.
              </li>
              <li>Emails already sent, and files people have downloaded or exported.</li>
            </ul>
          </Section>
        </div>
      )}
    </>
  );
}
