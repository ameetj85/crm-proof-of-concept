import type { Metadata } from "next";
import { createBackup, restoreBackup } from "@/actions/backups";
import { ActionButton } from "@/components/crm/action-buttons";
import { Field, FormDialog } from "@/components/crm/form";
import { Hint, HintedLabel } from "@/components/crm/hint";
import { LocalTime } from "@/components/crm/local-time";
import { Empty, PageHeader } from "@/components/crm/page-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePagePermission } from "@/lib/access";
import { backupFolder, checkBackup, keepCount, lastBackupError, listBackups } from "@/lib/backup";

export const metadata: Metadata = { title: "Backups" };

const fileSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export default async function BackupsPage() {
  await requirePagePermission({ backup: ["manage"] });
  const backups = listBackups().map((b) => ({ ...b, state: checkBackup(b.file) }));
  const error = lastBackupError();
  return (
    <>
      <PageHeader title="Backups">
        <ActionButton hint="Save a copy of all data as it is now" action={createBackup}>
          Back up now
        </ActionButton>
      </PageHeader>
      {error && (
        <p role="alert" className="mb-4 rounded-lg border border-destructive p-3 text-sm text-destructive">
          The last automatic backup failed: {error}
        </p>
      )}
      <p className="mb-4 max-w-prose text-sm text-muted-foreground">
        The app backs itself up once a day while it&apos;s running and keeps the newest {keepCount()}. Copies
        are saved in <code className="break-all">{backupFolder()}</code>. Download one now and then and keep
        it somewhere else, in case this computer fails. Backups contain all customer data, so store them
        safely.
      </p>
      {backups.length === 0 && <Empty>No backups yet.</Empty>}
      {backups.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Made</TableHead>
              <TableHead>
                <HintedLabel
                  label="Type"
                  hint="Regular copies are made daily or with Back up now. Safety copies are made just before a restore, so you can undo it"
                />
              </TableHead>
              <TableHead className="text-right">Size</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {backups.map((b) => (
              <TableRow key={b.name} data-backup={b.name}>
                <TableCell className="font-medium">
                  <LocalTime value={b.createdAt} />
                </TableCell>
                <TableCell>
                  <span className="flex flex-wrap gap-1">
                    {b.safety ? "Safety copy" : "Regular"}
                    {b.state === "damaged" && <Badge variant="destructive">Damaged</Badge>}
                    {b.state === "older" && (
                      <Hint hint="Made before an app update. Restore it from the command line, as described in the README">
                        <Badge variant="outline" tabIndex={0}>
                          Older version
                        </Badge>
                      </Hint>
                    )}
                  </span>
                </TableCell>
                <TableCell className="text-right tabular-nums">{fileSize(b.size)}</TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Hint hint="Save this copy to your computer">
                      <Button size="sm" variant="ghost" asChild>
                        {/* A plain link, not next/link: prefetching would run the download. */}
                        <a href={`/api/backups/${b.name}`} download>
                          Download
                        </a>
                      </Button>
                    </Hint>
                    {b.state === "ready" && (
                      <FormDialog
                        title="Restore this backup?"
                        description="All data goes back to how it was then, including passwords, roles and two-factor sign-in. Anything added or changed since disappears from the app, for everyone. A safety copy of the current data is saved first, and everyone has to sign in again."
                        hint="Take all data back to this copy"
                        submitLabel="Restore"
                        submitHint="Replace all current data with this copy"
                        action={restoreBackup.bind(null, b.name)}
                        trigger={
                          <Button size="sm" variant="outline">
                            Restore
                          </Button>
                        }
                      >
                        <p className="text-sm">
                          Backup made <LocalTime value={b.createdAt} />
                        </p>
                        <Field
                          name="password"
                          label="Your current password"
                          type="password"
                          autoComplete="current-password"
                        />
                      </FormDialog>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}
