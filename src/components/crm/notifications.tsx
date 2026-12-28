"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { markRead } from "@/actions/personal";
import { Hint } from "@/components/crm/hint";
import { LocalTime } from "@/components/crm/local-time";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

type Item = { id: string; message: string; href: string; readAt: string | null; createdAt: string };
type Inbox = { unread: number; items: Item[] };

export function Notifications() {
  const pathname = usePathname();
  const [inbox, setInbox] = useState<Inbox>({ unread: 0, items: [] });

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/notifications");
      // Signed out in another tab: the reply is a redirect to the sign-in page.
      if (!response.ok || response.redirected) return;
      setInbox(await response.json());
    } catch {
      // Offline. The next check will catch up.
    }
  }, []);

  // On every page change, on coming back to the tab, and each minute while it's in view.
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    check();
    const timer = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [pathname, refresh]);

  const read = async (id?: string) => {
    await markRead(id);
    await refresh();
  };
  const { unread, items } = inbox;

  return (
    <DropdownMenu onOpenChange={(open) => void (open && refresh())}>
      <Hint hint="Leads, deals and tasks that were assigned to you">
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="icon"
            className="relative"
            aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
          >
            <Bell />
            {unread > 0 && (
              <span
                aria-hidden
                className="absolute -top-1.5 -right-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white"
              >
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </Button>
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent align="end" className="max-h-96 w-80 max-w-[calc(100vw-1.5rem)]">
        {items.length === 0 && (
          <p className="p-3 text-sm text-muted-foreground">
            Nothing yet. You&apos;ll be told here when a lead, deal or task is assigned to you.
          </p>
        )}
        {unread > 0 && (
          <>
            <Hint hint="Clear the unread count" side="left">
              <DropdownMenuItem onSelect={() => void read()}>Mark all as read</DropdownMenuItem>
            </Hint>
            <DropdownMenuSeparator />
          </>
        )}
        {items.map((n) => (
          <DropdownMenuItem key={n.id} asChild onSelect={() => void (n.readAt || read(n.id))}>
            <Link href={n.href} prefetch={false} className="grid gap-0.5">
              <span className={cn("break-words whitespace-normal", !n.readAt && "font-semibold")}>
                {n.message}
                {!n.readAt && <span className="sr-only"> (unread)</span>}
              </span>
              <span className="text-xs text-muted-foreground">
                <LocalTime value={new Date(n.createdAt)} />
              </span>
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
