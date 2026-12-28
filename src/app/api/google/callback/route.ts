import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/access";
import { audit } from "@/lib/audit";
import { connectGoogle, GoogleError, syncGoogle } from "@/lib/google";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const user = await requireUser();
  const { searchParams } = request.nextUrl;
  const jar = await cookies();
  const state = jar.get("google_state")?.value;
  jar.delete({ name: "google_state", path: "/api/google" });
  const code = searchParams.get("code");
  let outcome = "connected";
  if (searchParams.get("error")) outcome = "cancelled";
  else if (!state || state !== searchParams.get("state") || !code) outcome = "failed";
  else {
    try {
      await connectGoogle(user.id, code);
      await audit(prisma, user, "google.connect", user.id, `${user.name} connected Google`);
    } catch (error) {
      if (!(error instanceof GoogleError)) console.error("Connecting Google failed:", error);
      outcome = error instanceof GoogleError ? "refused" : "failed";
    }
    // A first sync that fails is shown on the account page.
    if (outcome === "connected") await syncGoogle(user.id).catch(() => {});
  }
  redirect(`/account?google=${outcome}`);
}
