import { disconnectMyGoogle, syncMyGoogle } from "@/actions/google";
import { ActionButton, ConfirmButton } from "@/components/crm/action-buttons";
import { Hint } from "@/components/crm/hint";
import { LocalTime } from "@/components/crm/local-time";
import { Section } from "@/components/crm/page-parts";
import { Button } from "@/components/ui/button";
import type { CurrentUser } from "@/lib/access";
import { googleClient } from "@/lib/google";
import { prisma } from "@/lib/prisma";

const OUTCOMES: Record<string, string> = {
  cancelled: "You didn't give permission, so nothing was connected.",
  refused: "Not connected. Allow both email and calendar on Google's page.",
  failed: "Something went wrong while connecting. Try again.",
};

export async function GoogleSettings({ user, outcome }: { user: CurrentUser; outcome: string }) {
  const account = await prisma.googleAccount.findUnique({ where: { userId: user.id } });
  const ready = googleClient() !== null;
  if (!ready && !account && user.role !== "admin") return null;
  return (
    <Section title="Gmail and Google Calendar">
      <div className="grid gap-3 text-sm">
        {!account && OUTCOMES[outcome] && (
          <p role="alert" className="text-destructive">
            {OUTCOMES[outcome]}
          </p>
        )}
        {account ? (
          <>
            <p>
              Connected to <strong>{account.email}</strong>
              {account.syncedAt && (
                <span className="block text-xs text-muted-foreground">
                  Last synced <LocalTime value={account.syncedAt} />
                </span>
              )}
            </p>
            {account.problem && (
              <p role="alert" className="text-destructive">
                {account.problem}
              </p>
            )}
          </>
        ) : (
          <p>
            Log your email and meetings with contacts and leads automatically. Only addresses, subjects and
            dates are read, never the text of an email.
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Subjects and meeting titles are added to the timelines of matching contacts and open leads, where
          managers and the record&apos;s owner can read them. Everything else is ignored.
        </p>
        <div className="flex flex-wrap gap-2">
          {ready && (!account || account.problem) && (
            <Hint hint="Go to Google to choose an account and give permission">
              <Button asChild variant={account ? "outline" : "default"}>
                {/* A plain link, not next/link: prefetching would start the sign-in. */}
                <a href="/api/google/connect">{account ? "Connect again" : "Connect Google"}</a>
              </Button>
            </Hint>
          )}
          {account && (
            <>
              <ActionButton
                variant="outline"
                hint="Check for new email and meetings now. This also happens every 15 minutes"
                action={syncMyGoogle}
              >
                Sync now
              </ActionButton>
              <ConfirmButton
                variant="ghost"
                hint="Stop logging email and meetings"
                title="Disconnect Google?"
                description="Nothing new will be logged. Entries already in timelines stay."
                confirmLabel="Disconnect"
                action={disconnectMyGoogle}
              >
                Disconnect
              </ConfirmButton>
            </>
          )}
        </div>
        {!ready && user.role === "admin" && (
          <p className="text-muted-foreground">
            Not set up yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env, as the README describes.
          </p>
        )}
      </div>
    </Section>
  );
}
