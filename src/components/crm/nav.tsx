"use client";

import {
  BarChart3,
  Building2,
  ClipboardList,
  Columns3,
  Handshake,
  LayoutDashboard,
  Inbox,
  ListTodo,
  LogOut,
  Magnet,
  Rocket,
  TextCursorInput,
  UserCog,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

const MAIN = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/leads", label: "Leads", icon: Magnet },
  { href: "/contacts", label: "Contacts", icon: Users },
  { href: "/companies", label: "Companies", icon: Building2 },
  { href: "/deals", label: "Deals", icon: Handshake },
  { href: "/onboarding", label: "Onboarding", icon: Rocket },
  { href: "/tasks", label: "Tasks", icon: ListTodo },
  { href: "/reports", label: "Reports", icon: BarChart3 },
];
const ADMIN = [
  { href: "/admin/users", label: "Users", icon: UserCog },
  { href: "/admin/pipeline", label: "Pipeline", icon: Columns3 },
  { href: "/admin/fields", label: "Custom fields", icon: TextCursorInput },
  { href: "/admin/leads", label: "Lead capture", icon: Inbox },
  { href: "/admin/audit", label: "Audit log", icon: ClipboardList },
];

/** Hiding admin links is cosmetic: each admin page checks permissions itself. */
export function Nav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex gap-1 overflow-x-auto md:flex-col">
      {[...MAIN, ...(isAdmin ? ADMIN : [])].map(({ href, label, icon: Icon }) => {
        const active = pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm text-white/85 hover:bg-white/10 hover:text-white",
              active && "bg-white/15 font-medium text-white",
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function SignOutButton() {
  const router = useRouter();
  return (
    <Button
      variant="ghost"
      size="sm"
      className="hover:bg-white/10 hover:text-white dark:hover:bg-white/10"
      onClick={async () => {
        await authClient.signOut();
        router.push("/login");
        router.refresh();
      }}
    >
      <LogOut /> Sign out
    </Button>
  );
}
