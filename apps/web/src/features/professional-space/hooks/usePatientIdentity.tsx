"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { PatientProfessionalSpace, User } from "@/lib/types";
import { patientProfessionalSpaceContext } from "@/features/professional-space/model/professional-space";

type IdentityState =
  | { status: "loading" | "empty"; data: null }
  | { status: "ready"; data: PatientProfessionalSpace }
  | { status: "error"; data: PatientProfessionalSpace | null };
const initial: IdentityState = { status: "loading", data: null };
export const PatientIdentityContext = createContext({ ...initial, logoPath: "", slug: null as string | null } as IdentityState & { logoPath: string; slug: string | null });
export const usePatientIdentity = () => useContext(PatientIdentityContext);

/** Memory only, scoped to the authenticated account and hostname. No cross-account cache. */
export function usePatientIdentitySource(user: User | null, path: string) {
  const host = typeof window === "undefined" ? "" : window.location.hostname;
  const context = patientProfessionalSpaceContext(host, process.env.NEXT_PUBLIC_SPACE_DOMAIN || "acolira.com.br");
  const owner = user?.role === "PATIENT" ? user.id + ":" + host : "";
  const [stored, setStored] = useState<{ owner: string; state: IdentityState }>({ owner: "", state: initial });
  const sequence = useRef(0);
  useEffect(() => {
    if (!owner) setStored({ owner: "", state: initial });
    let active = true;
    let pending = false;
    const invalidate = () => {
      sequence.current++;
      pending = false;
      setStored({ owner, state: initial });
    };
    const reload = async () => {
      if (!owner || pending) return;
      pending = true;
      const ticket = ++sequence.current;
      try {
        const data = await api<PatientProfessionalSpace | null>(context.dataPath);
        if (active && ticket === sequence.current) setStored({ owner, state: data ? { status: "ready", data } : { status: "empty", data: null } });
      } catch (error) {
        if (active && ticket === sequence.current) {
          const denied = error instanceof ApiError && [401, 403, 404].includes(error.status);
          setStored(previous => ({ owner, state: { status: "error", data: denied || previous.owner !== owner ? null : previous.state.data } }));
        }
      } finally { if (ticket === sequence.current) pending = false; }
    };
    const changed = () => { invalidate(); void reload(); };
    const signedOut = () => { active = false; invalidate(); };
    const visible = () => { if (document.visibilityState === "visible") void reload(); };
    void reload();
    window.addEventListener("focus", reload);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("acolira:relationship-changed", changed);
    window.addEventListener("acolira:signed-out", signedOut);
    return () => {
      active = false;
      window.removeEventListener("focus", reload);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("acolira:relationship-changed", changed);
      window.removeEventListener("acolira:signed-out", signedOut);
    };
  }, [owner, context.dataPath, path]);
  const state: IdentityState = !owner ? { status: "empty", data: null } : stored.owner === owner ? stored.state : initial;
  return { ...state, logoPath: context.logoPath, slug: context.slug };
}
