"use client";
// Adapted from caee4cd; account-scoped presentation preference, no theme state.
import { useCallback, useSyncExternalStore } from "react";

const CHANGE_EVENT = "acolira:sidebar-collapsed";
const memory = new Map<string, boolean>();
const storageKey = (userId: string) => `acolira.sidebar.collapsed.${userId}`;

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}

export function useSidebarCollapsed(userId: string) {
  const getSnapshot = useCallback(() => {
    try {
      return window.localStorage.getItem(storageKey(userId)) === "1";
    } catch {
      return memory.get(userId) ?? false;
    }
  }, [userId]);
  const collapsed = useSyncExternalStore(subscribe, getSnapshot, () => false);
  const setCollapsed = useCallback((next: boolean) => {
    memory.set(userId, next);
    try {
      if (next) window.localStorage.setItem(storageKey(userId), "1");
      else window.localStorage.removeItem(storageKey(userId));
    } catch {
      // Storage denied: keep a non-sensitive preference in memory for this session.
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, [userId]);
  return [collapsed, setCollapsed] as const;
}

export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (callback) => {
      if (typeof window.matchMedia !== "function") return () => {};
      const media = window.matchMedia(query);
      media.addEventListener("change", callback);
      return () => media.removeEventListener("change", callback);
    },
    () => typeof window.matchMedia === "function" ? window.matchMedia(query).matches : false,
    () => false,
  );
}
