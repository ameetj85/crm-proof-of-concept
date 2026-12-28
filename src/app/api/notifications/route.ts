import { requireUser } from "@/lib/access";
import { prisma } from "@/lib/prisma";

/** For the bell in the header, which checks for new ones while the app is open. */
export async function GET() {
  const { id: userId } = await requireUser();
  const [unread, items] = await Promise.all([
    prisma.notification.count({ where: { userId, readAt: null } }),
    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 15,
      select: { id: true, message: true, href: true, readAt: true, createdAt: true },
    }),
  ]);
  return Response.json({ unread, items });
}
