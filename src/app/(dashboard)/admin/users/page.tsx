import type { Metadata } from "next";
import { inviteUser, revokeInvitation } from "@/actions/invitations";
import { setUserBanned, setUserRole } from "@/actions/admin";
import { ActionButton, ConfirmButton, RoleSelect } from "@/components/crm/action-buttons";
import { Field, FormDialog, SelectField } from "@/components/crm/form";
import { Empty, PageHeader, Section } from "@/components/crm/page-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePagePermission } from "@/lib/access";
import { formatDay } from "@/lib/format";
import { ROLES } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = { title: "Users" };

export default async function UsersPage() {
  const me = await requirePagePermission({ user: ["list"] });
  const users = await prisma.user.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, email: true, role: true, banned: true },
  });
  const invitations = await prisma.invitation.findMany({
    where: { acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  return (
    <>
      <PageHeader title="Users">
        <FormDialog
          title="Invite user"
          hint="Email someone a link to create their account"
          description="They'll get an email with a link to create their account. Inviting the same address again replaces the old link."
          submitLabel="Send invitation"
          submitHint="Email the invitation now"
          action={inviteUser}
          trigger={<Button>Invite user</Button>}
        >
          <Field name="email" label="Email" type="email" />
          <SelectField
            name="role"
            label="Role"
            options={ROLES.map((r) => ({ value: r, label: r }))}
            defaultValue="rep"
          />
        </FormDialog>
      </PageHeader>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.map((u) => (
            <TableRow key={u.id}>
              <TableCell className="font-medium">
                {u.name} {u.banned && <Badge variant="destructive">Banned</Badge>}
              </TableCell>
              <TableCell>{u.email}</TableCell>
              <TableCell>
                <RoleSelect
                  value={u.role ?? "rep"}
                  roles={ROLES}
                  label={`Role for ${u.email}`}
                  disabled={u.id === me.id}
                  action={setUserRole.bind(null, u.id)}
                />
              </TableCell>
              <TableCell className="text-right">
                {u.id !== me.id &&
                  (u.banned ? (
                    <ActionButton
                      size="sm"
                      variant="outline"
                      aria-label={`Unban ${u.email}`}
                      hint="Let this person sign in again"
                      action={setUserBanned.bind(null, u.id, false)}
                    >
                      Unban
                    </ActionButton>
                  ) : (
                    <ConfirmButton
                      size="sm"
                      variant="outline"
                      aria-label={`Ban ${u.email}`}
                      hint="Sign this person out and block them. Their records are kept"
                      title={`Ban ${u.name}?`}
                      description="They are signed out immediately and can't sign in again until unbanned. Their records are kept."
                      confirmLabel="Ban user"
                      action={setUserBanned.bind(null, u.id, true)}
                    >
                      Ban
                    </ConfirmButton>
                  ))}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="mt-6">
        <Section title="Pending invitations">
          {invitations.length === 0 && <Empty>None.</Empty>}
          <ul className="grid gap-2 text-sm">
            {invitations.map((i) => (
              <li key={i.id} className="flex items-center gap-3">
                <span className="font-medium">{i.email}</span>
                <Badge variant="outline">{i.role}</Badge>
                <span className="text-muted-foreground">Expires {formatDay(i.expiresAt)}</span>
                <ActionButton
                  size="sm"
                  variant="outline"
                  className="ml-auto"
                  aria-label={`Revoke ${i.email}`}
                  hint="Cancel this invitation so its link stops working"
                  action={revokeInvitation.bind(null, i.id)}
                >
                  Revoke
                </ActionButton>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </>
  );
}
