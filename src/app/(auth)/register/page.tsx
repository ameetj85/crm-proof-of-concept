import type { Metadata } from "next";
import Link from "next/link";
import { AcceptInvitationForm } from "@/components/crm/auth-form";
import { pendingInvitation } from "@/lib/invitations";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = {
  title: "Create account",
  referrer: "no-referrer", // the URL contains the invitation token
  robots: { index: false },
};

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const { token } = await searchParams;
  const invitation =
    typeof token === "string" ? await prisma.invitation.findFirst({ where: pendingInvitation(token) }) : null;
  if (typeof token !== "string" || !invitation) {
    return (
      <>
        <h1 className="mb-2 text-xl font-semibold">Invitation needed</h1>
        <p className="text-sm text-muted-foreground">
          This link is missing, expired or already used. Ask an admin for a new one, or{" "}
          <Link className="text-foreground underline" href="/login">
            sign in
          </Link>
          .
        </p>
      </>
    );
  }
  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Create account</h1>
      <AcceptInvitationForm token={token} email={invitation.email} />
    </>
  );
}
