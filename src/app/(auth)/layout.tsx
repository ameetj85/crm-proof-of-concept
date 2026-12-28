import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ThemeToggle } from "@/components/crm/theme-toggle";
import { auth } from "@/lib/auth";

export default async function AuthLayout({ children }: LayoutProps<"/">) {
  if (await auth.api.getSession({ headers: await headers() })) redirect("/dashboard");
  return (
    <main className="grid min-h-screen place-items-center bg-gradient-sidebar p-4">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-sm rounded-xl border bg-card p-6 shadow-xl">{children}</div>
    </main>
  );
}
