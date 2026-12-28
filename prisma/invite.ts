import "dotenv/config";
import { issueInvitation } from "../src/lib/invitations";
import { prisma } from "../src/lib/prisma";
import { inviteSchema } from "../src/types/crm";

// Creates the first admin on a new install, or lets a locked-out team back in.
async function main() {
  const [email, role = "admin"] = process.argv.slice(2);
  const input = inviteSchema.safeParse({ email, role });
  if (!input.success) throw new Error("Usage: npm run invite -- <email> [admin|manager|rep]");
  if (await prisma.user.count({ where: { email: input.data.email } })) {
    throw new Error("Someone with that email already has an account.");
  }
  const { link } = await issueInvitation(input.data.email, input.data.role, "Command line");
  console.log(link);
}

main()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
