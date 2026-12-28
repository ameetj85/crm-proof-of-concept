import { Nav, SignOutButton } from "@/components/crm/nav";
import { ThemeToggle } from "@/components/crm/theme-toggle";
import { requireUser } from "@/lib/access";

export default async function DashboardLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  return (
    <div className="min-h-screen md:grid md:grid-cols-[13rem_1fr]">
      <aside className="flex flex-col gap-4 border-b p-3 md:sticky md:top-0 md:h-screen md:border-r md:border-b-0">
        <p className="px-2.5 font-semibold">CRM</p>
        <Nav isAdmin={user.role === "admin"} />
        <div className="flex items-center justify-between gap-2 md:mt-auto md:flex-col md:items-start">
          <p className="px-2.5 text-sm">
            {user.name}
            <span className="block text-xs text-muted-foreground">{user.role}</span>
          </p>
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
