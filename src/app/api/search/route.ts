import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/access";
import { cleanQuery, searchAll } from "@/lib/search";

/** Results for the header's search box while someone types. */
export async function GET(request: NextRequest) {
  const user = await requireUser();
  const groups = await searchAll(user, cleanQuery(request.nextUrl.searchParams.get("q")), 5);
  return Response.json({
    total: groups.reduce((sum, g) => sum + g.total, 0),
    rows: groups.flatMap((g) =>
      g.rows.map(({ id, name, match }) => ({ href: `${g.path}/${id}`, name, match, where: g.title })),
    ),
  });
}
