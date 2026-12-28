import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/access";
import { consentUrl, googleClient } from "@/lib/google";
import { newToken } from "@/lib/tokens";

/** Sends the user to Google's permission page. The callback checks that the same browser returns. */
export async function GET() {
  await requireUser();
  const client = googleClient();
  if (!client) return new Response("Not found", { status: 404 });
  const state = newToken();
  (await cookies()).set("google_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.BETTER_AUTH_URL?.startsWith("https://") ?? false,
    path: "/api/google",
    maxAge: 600,
  });
  redirect(consentUrl(client.id, state));
}
