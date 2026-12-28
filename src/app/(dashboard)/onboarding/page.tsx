import type { Metadata } from "next";
import { moveOnboarding } from "@/actions/onboarding";
import { Kanban } from "@/components/crm/kanban";
import { Empty, PageHeader } from "@/components/crm/page-parts";
import { accessibleOnboarding, requireUser } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { ONBOARDING_PHASES } from "@/types/crm";

export const metadata: Metadata = { title: "Onboarding" };

const LABELS = { kickoff: "Kickoff", implementation: "Implementation", live: "Live" };

export default async function OnboardingPage() {
  const user = await requireUser();
  const onboardings = await prisma.onboarding.findMany({
    where: { AND: [{ cancelledAt: null }, accessibleOnboarding(user)] },
    orderBy: { createdAt: "desc" },
    take: 500,
    include: {
      deal: { select: { title: true, company: { select: { name: true } } } },
      owner: { select: { name: true } },
      milestones: { select: { doneAt: true } },
    },
  });
  return (
    <>
      <PageHeader title="Onboarding" />
      {onboardings.length === 0 && (
        <div className="mb-4">
          <Empty>Winning a deal starts its onboarding here.</Empty>
        </div>
      )}
      <Kanban
        stages={ONBOARDING_PHASES.map((p) => ({ id: p, name: LABELS[p] }))}
        action={moveOnboarding}
        cards={onboardings.map((o) => ({
          id: o.id,
          href: `/onboarding/${o.id}`,
          title: o.deal.title,
          stageId: o.phase,
          subtitle: [
            o.deal.company?.name,
            o.owner.name,
            `${o.milestones.filter((m) => m.doneAt).length}/${o.milestones.length} done`,
          ]
            .filter(Boolean)
            .join(" · "),
        }))}
      />
    </>
  );
}
