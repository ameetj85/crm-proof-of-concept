import type { Metadata } from "next";
import Link from "next/link";
import { Empty, PageHeader } from "@/components/crm/page-parts";
import { Hint } from "@/components/crm/hint";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/access";
import { duplicateGroups } from "@/lib/duplicates";
import { fullName } from "@/lib/format";

export const metadata: Metadata = { title: "Duplicate contacts" };

export default async function DuplicatesPage() {
  const user = await requireUser();
  const groups = await duplicateGroups(user);
  return (
    <>
      <PageHeader title="Duplicate contacts" />
      {groups.length === 0 && <Empty>No contacts share an email or phone number.</Empty>}
      <ul className="grid gap-4">
        {groups.map(([first, ...others]) => (
          <li
            key={[first, ...others].map((c) => c.id).join()}
            className="rounded-xl border bg-card p-4 text-sm"
          >
            <Person contact={first} />
            {others.map((c) => (
              <div key={c.id} className="mt-2 flex items-center justify-between gap-3 border-t pt-2">
                <Person contact={c} />
                <Hint hint="Compare the two side by side and choose what to keep">
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`/contacts/merge?keep=${first.id}&drop=${c.id}`}>Compare and merge</Link>
                  </Button>
                </Hint>
              </div>
            ))}
          </li>
        ))}
      </ul>
    </>
  );
}

function Person({ contact: c }: { contact: Awaited<ReturnType<typeof duplicateGroups>>[number][number] }) {
  return (
    <div>
      <Link href={`/contacts/${c.id}`} className="font-medium hover:underline">
        {fullName(c)}
      </Link>
      <p className="text-muted-foreground">
        {[c.email, c.phone, c.company?.name, c.owner.name].filter(Boolean).join(" · ")}
      </p>
    </div>
  );
}
