"use client";

import { Tooltip as TooltipPrimitive } from "radix-ui";
import { useEffect, type ComponentProps, type ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipProvider } from "@/components/ui/tooltip";

/** True while the last thing pressed was Tab. */
let tabbing = false;

export function HintProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => void (tabbing = e.key === "Tab");
    const onPointer = () => void (tabbing = false);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onPointer, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onPointer, true);
    };
  }, []);
  return (
    <TooltipProvider delayDuration={400} disableHoverableContent>
      {children}
    </TooltipProvider>
  );
}

/**
 * Explains a control on hover or keyboard focus. Wrap a dialog trigger from the outside. Wrap a
 * checkbox or a control that can be disabled in a <span> first: the tooltip overwrites the
 * checkbox's data-state, and disabled controls get no pointer events.
 */
export function Hint({
  hint,
  side,
  children,
}: {
  hint: string;
  side?: ComponentProps<typeof TooltipContent>["side"];
  children: ReactNode;
}) {
  return (
    <Tooltip>
      {/* The unstyled trigger, because the one in components/ui would replace the button's data-slot. */}
      <TooltipPrimitive.Trigger
        asChild
        data-hint=""
        // A closing dialog hands focus back to its button. Only show the hint if the user tabbed there.
        onFocus={(e) => {
          if (!tabbing) e.preventDefault();
        }}
      >
        {children}
      </TooltipPrimitive.Trigger>
      {/* Never in the way of a click on whatever it covers. */}
      <TooltipContent side={side} sideOffset={6} className="pointer-events-none">
        {hint}
      </TooltipContent>
    </Tooltip>
  );
}

/** Text with an explanation, for column headings and figures. The dotted line shows there is one. */
export function HintedLabel({ label, hint }: { label: string; hint: string }) {
  return (
    <Hint hint={hint}>
      <span tabIndex={0} className="cursor-help underline decoration-dotted underline-offset-4">
        {label}
      </span>
    </Hint>
  );
}
