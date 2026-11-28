"use client";

import { useCallback, useLayoutEffect, useState } from "react";

import type { Appearance } from "@acolira/design-tokens";
export type { Appearance } from "@acolira/design-tokens";

/** The preference belongs to a browser account, not to the professional's brand. */
export function appearanceStorageKey(userId: string, host: string): string {
  return `acolira:appearance:${host}:${encodeURIComponent(userId)}`;
}

export function parseAppearance(value: string | null): Appearance {
  return value === "dark" ? "dark" : "light";
}

/** Browser-only preference. Always guard against carrying another account's state. */
export function useAppearance(userId: string, enabled: boolean): [Appearance, (next: Appearance) => void] {
  const [stored, setStored] = useState<{ owner: string; appearance: Appearance }>({
    owner: "",
    appearance: "light",
  });

  // Layout effect avoids a second client-side paint after hydration when possible.
  useLayoutEffect(() => {
    if (!enabled || !userId) {
      setStored({ owner: "", appearance: "light" });
      return;
    }
    const owner = appearanceStorageKey(userId, window.location.host);
    let value: string | null = null;
    try {
      value = window.localStorage.getItem(owner);
    } catch {
      // Storage can be unavailable; light mode remains usable.
    }
    setStored({ owner, appearance: parseAppearance(value) });
  }, [enabled, userId]);

  const change = useCallback((next: Appearance) => {
    if (!enabled || !userId) return;
    const owner = appearanceStorageKey(userId, window.location.host);
    try {
      window.localStorage.setItem(owner, next);
    } catch {
      // Theme choice still works in memory if persistence is blocked.
    }
    setStored({ owner, appearance: next });
  }, [enabled, userId]);

  const owner = enabled && userId && typeof window !== "undefined"
    ? appearanceStorageKey(userId, window.location.host)
    : "";
  const appearance = stored.owner === owner ? stored.appearance : "light";
  useLayoutEffect(() => {
    const root = document.documentElement;
    const previous = root.getAttribute("data-appearance");
    root.setAttribute("data-appearance", enabled ? appearance : "light");
    return () => {
      if (previous === null) root.removeAttribute("data-appearance");
      else root.setAttribute("data-appearance", previous);
    };
  }, [appearance, enabled]);
  return [appearance, change];
}
