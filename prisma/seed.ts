import "dotenv/config";
import { auth } from "../src/lib/auth";
import { refreshScore } from "../src/lib/leads";
import { prisma } from "../src/lib/prisma";

const PASSWORD = "password123";
const USERS = [
  { name: "Avery Admin", email: "admin@crm.local", role: "admin" },
  { name: "Morgan Manager", email: "manager@crm.local", role: "manager" },
  { name: "Riley Rep", email: "rep@crm.local", role: "rep" },
  { name: "Sam Seller", email: "rep2@crm.local", role: "rep" },
] as const;

const STAGES = [
  { name: "Qualified", probability: 20, type: "open" },
  { name: "Proposal", probability: 50, type: "open" },
  { name: "Negotiation", probability: 75, type: "open" },
  { name: "Closed Won", probability: 100, type: "won" },
  { name: "Closed Lost", probability: 0, type: "lost" },
];

const inDays = (n: number) => {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + n);
  return d;
};

async function seedPhase2(ids: Record<string, string>) {
  if (!(await prisma.playbookItem.count())) {
    const stageId = async (name: string) => (await prisma.pipelineStage.findUnique({ where: { name } }))?.id;
    const [proposal, negotiation] = [await stageId("Proposal"), await stageId("Negotiation")];
    if (proposal) {
      await prisma.playbookItem.create({
        data: {
          stageId: proposal,
          kind: "template",
          title: "Proposal follow-up",
          body: "Hi {{firstName}},\n\nDid you get a chance to look at our proposal for {{company}}?\n\n{{me}}",
          position: 0,
        },
      });
    }
    if (negotiation) {
      await prisma.playbookItem.create({
        data: {
          stageId: negotiation,
          kind: "checklist",
          title: "Contract reviewed by legal",
          required: true,
          position: 0,
        },
      });
    }
  }
  if (await prisma.lead.count()) return;
  const leads = [
    {
      firstName: "Noor",
      lastName: "Haddad",
      companyName: "Adventure Works",
      companySize: 1200,
      territory: "UK",
      source: "webinar",
      status: "qualified",
    },
    {
      firstName: "Chris",
      lastName: "Vale",
      companyName: "Wingtip Toys",
      companySize: 80,
      territory: "US",
      source: "web form",
      status: "new",
    },
  ];
  for (const lead of leads) {
    const { id } = await prisma.lead.create({
      data: {
        ...lead,
        email: `${lead.firstName.toLowerCase()}@leads.example`,
        ownerId: ids["rep@crm.local"],
        events: { create: { type: "form_submission" } },
      },
    });
    await prisma.$transaction((tx) => refreshScore(tx, id));
  }
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to seed: these accounts have a publicly known password.");
  }

  const ids: Record<string, string> = {};
  for (const u of USERS) {
    const existing = await prisma.user.findUnique({ where: { email: u.email } });
    ids[u.email] =
      existing?.id ?? (await auth.api.createUser({ body: { ...u, password: PASSWORD } })).user.id;
  }

  if (!(await prisma.pipelineStage.count())) {
    await prisma.pipelineStage.createMany({
      data: STAGES.map((s, position) => ({ ...s, position })),
    });
  }
  await seedPhase2(ids);
  if (await prisma.company.count()) return console.log("CRM records already present, skipping.");

  const stage = Object.fromEntries((await prisma.pipelineStage.findMany()).map((s) => [s.name, s.id]));
  const rows = [
    [
      "rep@crm.local",
      "Northwind Traders",
      "northwind.example",
      "Retail",
      "Dana",
      "Fields",
      "Website rollout",
      48000,
      "Proposal",
    ],
    [
      "rep@crm.local",
      "Contoso Health",
      "contoso.example",
      "Healthcare",
      "Lee",
      "Park",
      "Patient portal",
      125000,
      "Negotiation",
    ],
    [
      "rep@crm.local",
      "Fabrikam",
      "fabrikam.example",
      "Manufacturing",
      "Jo",
      "Stone",
      "Support plan",
      18000,
      "Closed Won",
    ],
    [
      "rep2@crm.local",
      "Tailspin Toys",
      "tailspin.example",
      "Retail",
      "Kim",
      "Reyes",
      "Inventory pilot",
      32000,
      "Qualified",
    ],
    [
      "rep2@crm.local",
      "Litware",
      "litware.example",
      "Software",
      "Pat",
      "Quinn",
      "Annual license",
      60000,
      "Closed Lost",
    ],
  ] as const;

  for (const [
    i,
    [email, name, domain, industry, firstName, lastName, title, value, stageName],
  ] of rows.entries()) {
    const ownerId = ids[email];
    const company = await prisma.company.create({ data: { name, domain, industry, ownerId } });
    const contact = await prisma.contact.create({
      data: {
        firstName,
        lastName,
        email: `${firstName.toLowerCase()}@${domain}`,
        phone: `555-555-010${i}`,
        phoneKey: `555555010${i}`,
        role: "Buyer",
        companyId: company.id,
        ownerId,
      },
    });
    const deal = await prisma.deal.create({
      data: {
        title,
        value,
        stageId: stage[stageName],
        closeDate: inDays(14 + i * 7),
        stageEvents: { create: { stageId: stage[stageName] } },
        closedAt: stageName.startsWith("Closed") ? new Date() : null,
        contactId: contact.id,
        companyId: company.id,
        ownerId,
      },
    });
    await prisma.activity.create({
      data: {
        type: "call",
        notes: `Intro call about ${title.toLowerCase()}.`,
        occurredAt: inDays(-3 - i),
        contactId: contact.id,
        dealId: deal.id,
        ownerId,
      },
    });
    await prisma.task.create({
      data: {
        title: `Follow up with ${firstName}`,
        priority: i % 2 ? "medium" : "high",
        dueDate: inDays(i - 1),
        contactId: contact.id,
        dealId: deal.id,
        ownerId,
      },
    });
  }
  console.log(`Seeded. Sign in as ${USERS.map((u) => u.email).join(", ")} with "${PASSWORD}".`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
