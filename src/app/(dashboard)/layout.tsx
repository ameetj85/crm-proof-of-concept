import Link from "next/link";
import { FindAnything } from "@/components/crm/find-anything";
import { Hint } from "@/components/crm/hint";
import { Nav, SignOutButton } from "@/components/crm/nav";
import { Notifications } from "@/components/crm/notifications";
import { ThemeToggle } from "@/components/crm/theme-toggle";
import { requireSignedIn } from "@/lib/access";

export default async function DashboardLayout({ children }: LayoutProps<"/">) {
  const user = await requireSignedIn();
  // Until an admin has two-factor sign-in, the account page is the only one that opens.
  const ready = user.role !== "admin" || user.twoFactor;
  return (
    <div className="min-h-screen md:grid md:grid-cols-[13rem_1fr] print:block">
      <aside className="flex flex-col gap-4 bg-gradient-sidebar p-3 text-white md:sticky print:hidden md:top-0 md:h-screen">
        <p className="px-2.5 font-semibold">CRM</p>
        <Nav isAdmin={user.role === "admin"} />
        <div className="flex items-center justify-between gap-2 md:mt-auto md:flex-col md:items-start">
          <Hint hint="Change your password and set up two-factor sign-in" side="right">
            <Link href="/account" className="rounded-lg px-2.5 py-1 text-sm hover:bg-white/10">
              {user.name}
              <span className="block text-xs text-white/85">{user.role}</span>
            </Link>
          </Hint>
          <SignOutButton />
        </div>
      </aside>
      <div className="min-w-0">
        <div className="flex items-center gap-2 px-4 pt-4 md:px-8 print:hidden">
          {ready && <FindAnything />}
          {/* On phones the navigation comes first, so pin these to the top corner instead. */}
          <div className="absolute top-2 right-3 flex gap-2 md:static md:ml-auto">
            {ready && <Notifications />}
            <ThemeToggle />
          </div>
        </div>
        <main className="p-4 md:px-8 md:pt-5 md:pb-8">{children}</main>
      </div>
    </div>
  );
}
