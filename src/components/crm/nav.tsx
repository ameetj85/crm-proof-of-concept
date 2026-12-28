"use client";

import {
  BarChart3,
  Building2,
  ClipboardList,
  Columns3,
  DatabaseBackup,
  Handshake,
  LayoutDashboard,
  Inbox,
  Package,
  ShieldCheck,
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
import { Hint } from "@/components/crm/hint";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

const MAIN = [
  {
    href: "/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    hint: "Your pipeline, forecast and next tasks at a glance",
  },
  {
    href: "/leads",
    label: "Leads",
    icon: Magnet,
    hint: "New enquiries, scored and waiting to be qualified",
  },
  {
    href: "/contacts",
    label: "Contacts",
    icon: Users,
    hint: "The people you deal with",
  },
  {
    href: "/companies",
    label: "Companies",
    icon: Building2,
    hint: "The organisations your contacts and deals belong to",
  },
  {
    href: "/deals",
    label: "Deals",
    icon: Handshake,
    hint: "Move sales through the pipeline stages",
  },
  {
    href: "/onboarding",
    label: "Onboarding",
    icon: Rocket,
    hint: "Get customers up and running after a deal is won",
  },
  {
    href: "/tasks",
    label: "Tasks",
    icon: ListTodo,
    hint: "Follow-ups and to-dos, with due dates",
  },
  {
    href: "/products",
    label: "Products",
    icon: Package,
    hint: "What you sell and the prices, for writing quotes",
  },
  {
    href: "/reports",
    label: "Reports",
    icon: BarChart3,
    hint: "Conversion, revenue and activity over time",
  },
];
const ADMIN = [
  {
    href: "/admin/users",
    label: "Users",
    icon: UserCog,
    hint: "Invite people, change roles and ban accounts",
  },
  {
    href: "/admin/pipeline",
    label: "Pipeline",
    icon: Columns3,
    hint: "Edit deal stages and their playbooks",
  },
  {
    href: "/admin/fields",
    label: "Custom fields",
    icon: TextCursorInput,
    hint: "Add your own fields to contacts, companies, deals and leads",
  },
  {
    href: "/admin/leads",
    label: "Lead capture",
    icon: Inbox,
    hint: "Web form, routing rules and API keys for incoming leads",
  },
  {
    href: "/admin/privacy",
    label: "Privacy",
    icon: ShieldCheck,
    hint: "Export or erase everything held about one person",
  },
  {
    href: "/admin/audit",
    label: "Audit log",
    icon: ClipboardList,
    hint: "Who changed what, and when",
  },
  {
    href: "/admin/backups",
    label: "Backups",
    icon: DatabaseBackup,
    hint: "Back up, download and restore all data",
  },
];

/** Hiding admin links is cosmetic: each admin page checks permissions itself. */
export function Nav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex gap-1 overflow-x-auto md:flex-col">
      {[...MAIN, ...(isAdmin ? ADMIN : [])].map(({ href, label, icon: Icon, hint }) => {
        const active = pathname.startsWith(href);
        return (
          <Hint key={href} hint={hint} side="right">
            <Link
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
          </Hint>
        );
      })}
    </nav>
  );
}

export function SignOutButton() {
  const router = useRouter();
  return (
    <Hint hint="Sign out of the CRM on this device">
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
    </Hint>
  );
}
