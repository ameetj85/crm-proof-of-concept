import Link from "next/link";
import { Hint } from "@/components/crm/hint";
import { Nav, SignOutButton } from "@/components/crm/nav";
import { ThemeToggle } from "@/components/crm/theme-toggle";
import { requireSignedIn } from "@/lib/access";

export default async function DashboardLayout({ children }: LayoutProps<"/">) {
  const user = await requireSignedIn();
  return (
    <div className="min-h-screen md:grid md:grid-cols-[13rem_1fr]">
      <aside className="flex flex-col gap-4 bg-gradient-sidebar p-3 text-white md:sticky md:top-0 md:h-screen">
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
        {/* On phones the navigation comes first, so pin the toggle to the top corner instead. */}
        <div className="absolute top-2 right-3 md:static md:flex md:justify-end md:px-8 md:pt-4">
          <ThemeToggle />
        </div>
        <main className="p-4 md:px-8 md:pt-3 md:pb-8">{children}</main>
      </div>
    </div>
  );
}
