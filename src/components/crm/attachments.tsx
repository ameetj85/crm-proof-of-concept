import { Archive, ArchiveRestore, Trash2 } from "lucide-react";
import { deleteAttachment, setAttachmentArchived } from "@/actions/attachments";
import { ActionButton, ConfirmButton } from "@/components/crm/action-buttons";
import { Hint } from "@/components/crm/hint";
import { Empty, Section } from "@/components/crm/page-parts";
import { UploadButton } from "@/components/crm/upload-button";
import { can, type CurrentUser } from "@/lib/access";
import { attachmentAccess, type AttachmentTarget } from "@/lib/attachments";
import { archiveHint, formatDay } from "@/lib/format";
import { prisma } from "@/lib/prisma";

const size = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export async function Attachments({ user, target }: { user: CurrentUser; target: AttachmentTarget }) {
  const [files, canDelete] = await Promise.all([
    prisma.attachment.findMany({
      where: { AND: [target, attachmentAccess(user)] },
      orderBy: { createdAt: "desc" },
    }),
    can(user, { attachment: ["delete"] }),
  ]);
  const archived = files.filter((f) => f.archivedAt);
  const row = (f: (typeof files)[number]) => (
    <li key={f.id} className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <Hint hint="Download this file">
          <a href={`/api/attachments/${f.id}`} download className="font-medium break-words hover:underline">
            {f.name}
          </a>
        </Hint>
        <span className="block text-xs text-muted-foreground">
          {size(f.size)} · {f.uploadedBy} · {formatDay(f.createdAt)}
        </span>
      </div>
      <ActionButton
        size="icon-sm"
        variant="ghost"
        aria-label={`${f.archivedAt ? "Restore" : "Archive"} ${f.name}`}
        hint={archiveHint("file", f.archivedAt !== null)}
        action={setAttachmentArchived.bind(null, f.id, !f.archivedAt)}
      >
        {f.archivedAt ? <ArchiveRestore /> : <Archive />}
      </ActionButton>
      {canDelete && (
        <ConfirmButton
          size="icon-sm"
          variant="ghost"
          aria-label={`Delete ${f.name}`}
          title={`Delete ${f.name}?`}
          hint="Delete this file for good"
          description="This can't be undone."
          confirmLabel="Delete file"
          action={deleteAttachment.bind(null, f.id)}
        >
          <Trash2 />
        </ConfirmButton>
      )}
    </li>
  );
  return (
    <Section title="Files" action={<UploadButton target={target} />}>
      {files.length === archived.length && <Empty>No files.</Empty>}
      <ul className="grid gap-2 text-sm">{files.filter((f) => !f.archivedAt).map(row)}</ul>
      {archived.length > 0 && (
        <details className="mt-4 text-sm">
          <Hint hint="Show or hide archived files">
            <summary className="cursor-pointer text-muted-foreground">Archived ({archived.length})</summary>
          </Hint>
          <ul className="mt-3 grid gap-2">{archived.map(row)}</ul>
        </details>
      )}
    </Section>
  );
}
