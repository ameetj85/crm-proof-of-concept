import "dotenv/config";
import { refreshScore } from "../src/lib/leads";
import { prisma } from "../src/lib/prisma";

async function main() {
  const leads = await prisma.lead.findMany({ select: { id: true } });
  for (const { id } of leads) await prisma.$transaction((tx) => refreshScore(tx, id));
  console.log(`Rescored ${leads.length} leads.`);
}

main().finally(() => prisma.$disconnect());
