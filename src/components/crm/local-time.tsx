"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** Shows a timestamp in the viewer's time zone, which the server can't know. */
export function LocalTime({ value }: { value: Date }) {
  const iso = value.toISOString();
  const text = useSyncExternalStore(
    subscribe,
    () => value.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }),
    () => `${iso.slice(0, 16).replace("T", " ")} UTC`,
  );
  return <time dateTime={iso}>{text}</time>;
}
