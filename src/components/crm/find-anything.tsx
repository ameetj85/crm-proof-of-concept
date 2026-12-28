"use client";

import Form from "next/form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Hint } from "@/components/crm/hint";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Results = {
  q: string;
  total: number;
  rows: { href: string; name: string; match: string | null; where: string }[];
};

const COLUMNS = "grid grid-cols-[1fr_6rem] items-center gap-3 px-3";

/** Shows matches from every kind of record while typing. Enter opens the full results page. */
export function FindAnything() {
  const router = useRouter();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Results | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const request = useRef<AbortController>(undefined);

  /** Also drops an answer that's still on its way, so it can't reopen the list. */
  const cancel = () => {
    clearTimeout(timer.current);
    request.current?.abort();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      input.current?.select();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      clearTimeout(timer.current);
      request.current?.abort();
    };
  }, []);

  const search = async (text: string) => {
    const controller = new AbortController();
    request.current = controller;
    try {
      const response = await fetch(`/api/search?${new URLSearchParams({ q: text })}`, {
        signal: controller.signal,
      });
      // Signed out in another tab: the reply is a redirect to the sign-in page.
      if (!response.ok || response.redirected) return;
      const found = await response.json();
      if (controller.signal.aborted) return;
      setResults({ q: text, ...found });
      setActive(-1);
      setOpen(true);
    } catch {
      // Replaced by a newer search, or offline. Enter still works.
    }
  };

  const type = (value: string) => {
    setQ(value);
    setActive(-1);
    cancel();
    const text = value.trim();
    if (text) timer.current = setTimeout(() => void search(text), 150);
    else {
      setResults(null);
      setOpen(false);
    }
  };

  const close = () => {
    cancel();
    setOpen(false);
    setActive(-1);
  };
  const picked = () => {
    close();
    setQ("");
    setResults(null);
  };

  const rows = results?.rows ?? [];
  const showing = open && results !== null;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" && showing) {
      e.preventDefault(); // the browser would clear the box
      close();
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && rows.length) {
      e.preventDefault();
      if (!showing) return setOpen(true);
      // -1 is the box itself, between the last row and the first.
      const step = e.key === "ArrowDown" ? 1 : -1;
      const next = ((active + 1 + step + rows.length + 1) % (rows.length + 1)) - 1;
      setActive(next);
      document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && showing && rows[active]) {
      e.preventDefault();
      router.push(rows[active].href);
      picked();
    }
  };

  return (
    <div
      className="relative min-w-0 flex-1 md:max-w-md"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <Form action="/search" role="search" onSubmit={close}>
        {/* To the side, so it doesn't cover the results. */}
        <Hint
          side="right"
          hint="Look through leads, contacts, companies and deals as you type. Press Enter for all results. Shortcut: Ctrl+K"
        >
          <Input
            ref={input}
            name="q"
            type="search"
            required
            autoComplete="off"
            placeholder="Find a lead, contact, company or deal"
            aria-label="Find anything"
            role="combobox"
            aria-expanded={showing}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={showing && active >= 0 ? `${listId}-${active}` : undefined}
            value={q}
            onChange={(e) => type(e.target.value)}
            onFocus={() => results && setOpen(true)}
            onKeyDown={onKeyDown}
          />
        </Hint>
      </Form>
      <p role="status" className="sr-only">
        {showing ? `${results.total} found` : ""}
      </p>
      <div
        hidden={!showing}
        className="absolute inset-x-0 top-full z-50 mt-1.5 overflow-hidden rounded-xl border bg-popover text-sm text-popover-foreground shadow-lg"
      >
        {rows.length > 0 && (
          <div
            aria-hidden
            className={cn(COLUMNS, "border-b bg-muted/60 py-1.5 text-xs font-medium text-muted-foreground")}
          >
            <span>Result</span>
            <span>Found in</span>
          </div>
        )}
        <div id={listId} role="listbox" aria-label="Matches" className="max-h-[60vh] overflow-y-auto">
          {rows.map((r, i) => (
            <Link
              key={r.href}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              tabIndex={-1}
              href={r.href}
              prefetch={false}
              onMouseDown={(e) => e.preventDefault()} // keeps the cursor in the box
              onMouseEnter={() => setActive(i)}
              onClick={picked}
              className={cn(COLUMNS, "py-2", i === active && "bg-primary/10")}
            >
              <span className="min-w-0">
                <span className="block truncate">
                  <Highlight text={r.name} q={results?.q ?? ""} />
                </span>
                {r.match && (
                  <span className="block truncate text-xs text-muted-foreground">
                    <Highlight text={r.match} q={results?.q ?? ""} />
                  </span>
                )}
              </span>
              <span className="text-muted-foreground">{r.where}</span>
            </Link>
          ))}
        </div>
        {results && !rows.length && <p className="p-3 text-muted-foreground">Nothing found</p>}
        {results && results.total > rows.length && (
          <Hint hint="Open the full results page" side="right">
            <Link
              href={`/search?${new URLSearchParams({ q: results.q })}`}
              prefetch={false}
              onClick={close}
              className="block border-t px-3 py-2 font-medium text-primary hover:underline"
            >
              See all {results.total} results
            </Link>
          </Hint>
        )}
      </div>
    </div>
  );
}

/** Marks the parts of the text that were searched for. */
function Highlight({ text, q }: { text: string; q: string }) {
  const words = q.split(/\s+/).filter(Boolean);
  if (!words.length) return text;
  const pattern = new RegExp(
    `(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`,
    "i",
  );
  // Splitting on a group puts the matches at the odd positions.
  return text.split(pattern).map((part, i) =>
    i % 2 ? (
      <mark key={i} className="bg-transparent font-semibold text-primary">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}
