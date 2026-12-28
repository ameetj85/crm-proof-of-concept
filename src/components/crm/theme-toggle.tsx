"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Hint } from "@/components/crm/hint";
import { Button } from "@/components/ui/button";

/** Follows the system theme until clicked; the choice is then remembered in this browser. */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Hint hint="Switch between light and dark. This browser remembers your choice">
      <Button
        variant="outline"
        size="icon"
        aria-label="Switch between light and dark theme"
        onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      >
        {/* Chosen in CSS because the server doesn't know the theme. Shows what a click switches to. */}
        <Moon className="dark:hidden" />
        <Sun className="hidden dark:block" />
      </Button>
    </Hint>
  );
}
