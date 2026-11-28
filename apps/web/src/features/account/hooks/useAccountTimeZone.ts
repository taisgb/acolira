"use client";

import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import type { User } from "@/lib/types";
import { deviceTimeZoneSync } from "@/lib/device-time-zone";

/** Preserve automatic synchronization without overriding a manually chosen zone. */
export function useAccountTimeZone(user: User | null, setUser: Dispatch<SetStateAction<User | null>>) {
  const accountId = user && (user.role === "PATIENT" || user.role === "PSYCHOLOGIST") ? user.id : null;
  const profileRef = useRef(user);
  useEffect(() => { profileRef.current = user; }, [user]);
  useEffect(() => {
    if (!accountId) { deviceTimeZoneSync.reset(); return; }
    const sync = () => {
      void deviceTimeZoneSync.run(accountId, profileRef.current).then(view => {
        if (view) setUser(current => current && current.id === accountId ? { ...current, timeZone: view.timeZone, timeZoneSource: view.source } : current);
      });
    };
    const onVisible = () => { if (document.visibilityState === "visible") sync(); };
    sync();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [accountId, setUser]);
}
