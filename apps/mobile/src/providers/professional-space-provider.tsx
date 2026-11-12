import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from "react";
import { AppState } from "react-native";
import { useAuth } from "@/providers/auth-provider";
import { api } from "@/lib/api";
import type { PatientProfessionalSpace } from "@/lib/types";
import { defaultSpacePalette, paletteForTheme, type SpacePalette } from "@/features/professional-space/model/professional-space";

type ProfessionalSpaceContextValue = {
  space: PatientProfessionalSpace | null;
  palette: SpacePalette;
  loading: boolean;
  status: "loading" | "ready" | "empty" | "error";
  reload(invalidate?: boolean): Promise<void>;
};

const ProfessionalSpaceContext = createContext<ProfessionalSpaceContextValue>({
  space: null,
  palette: defaultSpacePalette,
  loading: true,
  status: "loading",
  async reload() {},
});

export function ProfessionalSpaceProvider({ children }: PropsWithChildren) {
  const { user } = useAuth();
  return <AccountProfessionalSpaceProvider key={user?.id ?? "signed-out"} enabled={user?.role === "PATIENT"}>{children}</AccountProfessionalSpaceProvider>;
}

function AccountProfessionalSpaceProvider({ children, enabled }: PropsWithChildren<{ enabled: boolean }>) {
  const request = useRef(0);
  const [status, setStatus] = useState<ProfessionalSpaceContextValue["status"]>("loading");
  const [space, setSpace] = useState<PatientProfessionalSpace | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async (invalidate = false) => {
    if (invalidate) { setSpace(null); setStatus("loading"); setLoading(true); }
    const version = ++request.current;
    if (!enabled) { setSpace(null); setStatus("empty"); setLoading(false); return; }
    try {
      // This endpoint enforces active relationship, PROFESSIONAL_SPACE and space_enabled.
      const result = await api<PatientProfessionalSpace | null>("/patient/professional-space");
      if (version !== request.current) return;
      setSpace(result);
      setStatus(result ? "ready" : "empty");
    } catch {
      if (version !== request.current) return;
      setSpace(null);
      setStatus("error");
    } finally {
      if (version === request.current) setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void reload();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void reload();
    });
    return () => { ++request.current; subscription.remove(); };
  }, [reload]);

  const palette = useMemo(() => paletteForTheme(space?.accentTheme, space?.accentHex), [space?.accentTheme, space?.accentHex]);
  const value = useMemo(() => ({ space, palette, loading, status, reload }), [space, palette, loading, status, reload]);
  return <ProfessionalSpaceContext.Provider value={value}>{children}</ProfessionalSpaceContext.Provider>;
}

export function useProfessionalSpace() {
  return useContext(ProfessionalSpaceContext);
}
