import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

export default async function AuthLayout({ children }: LayoutProps<"/">) {
  if (await auth.api.getSession({ headers: await headers() })) redirect("/dashboard");
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <div className="w-full max-w-sm rounded-xl border p-6">{children}</div>
    </main>
  );
}
