import { setPlaybookItemDone } from "@/actions/deals";
import { DoneCheckbox } from "@/components/crm/action-buttons";
import { CopyButton } from "@/components/crm/form";
import { Hint } from "@/components/crm/hint";
import { Section } from "@/components/crm/page-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Contact, Deal } from "@/generated/prisma/client";
import type { CurrentUser } from "@/lib/access";
import { prisma } from "@/lib/prisma";

/** The current stage's checklist and message templates. Nothing if the stage has none. */
export async function Playbook({
  user,
  deal,
  contact,
}: {
  user: CurrentUser;
  deal: Deal & { stage: { name: string }; company: { name: string } | null };
  contact: Contact | null;
}) {
  const items = await prisma.playbookItem.findMany({
    where: { stageId: deal.stageId },
    orderBy: { position: "asc" },
    include: { done: { where: { dealId: deal.id } } },
  });
  if (!items.length) return null;

  const values: Record<string, string> = {
    firstName: contact?.firstName ?? "there",
    company: deal.company?.name ?? "your company",
    deal: deal.title,
    me: user.name,
  };
  const fill = (text: string) => text.replace(/\{\{(\w+)\}\}/g, (all, key) => values[key] ?? all);

  return (
    <Section title={`${deal.stage.name} playbook`}>
      <ul className="grid gap-4 text-sm">
        {items.map((item) => {
          if (item.kind === "checklist") {
            const done = item.done[0];
            return (
              <li key={item.id} className="flex items-center gap-3">
                <DoneCheckbox
                  done={Boolean(done)}
                  label={item.title}
                  hint={
                    done
                      ? "Mark this step as not done"
                      : item.required
                        ? "Tick when done. The deal can't move forward without it"
                        : "Tick when done"
                  }
                  action={setPlaybookItemDone.bind(null, deal.id, item.id)}
                />
                <span>{item.title}</span>
                {item.required && !done && <Badge variant="outline">Required</Badge>}
                {done && <span className="text-xs text-muted-foreground">{done.doneBy}</span>}
              </li>
            );
          }
          const body = fill(item.body ?? "");
          return (
            <li key={item.id} className="grid gap-2">
              <div className="flex items-center gap-2">
                <span className="mr-auto font-medium">{item.title}</span>
                <CopyButton text={body} hint="Copy this message to paste anywhere" />
                {contact?.email && (
                  <Hint hint="Open your email app with this message filled in">
                    <Button variant="outline" asChild>
                      <a
                        href={`mailto:${contact.email}?subject=${encodeURIComponent(deal.title)}&body=${encodeURIComponent(body)}`}
                      >
                        Write email
                      </a>
                    </Button>
                  </Hint>
                )}
              </div>
              <p className="rounded-lg bg-muted/50 p-3 whitespace-pre-wrap">{body}</p>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
