import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import { AppState } from "react-native";
import { api } from "@/lib/api";
import type { PatientProfessionalSpace } from "@/lib/types";
import { defaultSpacePalette, paletteForTheme, type SpacePalette } from "@/features/professional-space/model/professional-space";

type ProfessionalSpaceContextValue = {
  space: PatientProfessionalSpace | null;
  palette: SpacePalette;
  loading: boolean;
  reload(): Promise<void>;
};

const ProfessionalSpaceContext = createContext<ProfessionalSpaceContextValue>({
  space: null,
  palette: defaultSpacePalette,
  loading: true,
  async reload() {},
});

export function ProfessionalSpaceProvider({ children }: PropsWithChildren) {
  const [space, setSpace] = useState<PatientProfessionalSpace | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      setSpace(await api<PatientProfessionalSpace | null>("/patient/professional-space"));
    } catch {
      setSpace(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void reload();
    });
    return () => subscription.remove();
  }, [reload]);

  const palette = useMemo(() => paletteForTheme(space?.accentTheme), [space?.accentTheme]);
  const value = useMemo(() => ({ space, palette, loading, reload }), [space, palette, loading, reload]);
  return <ProfessionalSpaceContext.Provider value={value}>{children}</ProfessionalSpaceContext.Provider>;
}

export function useProfessionalSpace() {
  return useContext(ProfessionalSpaceContext);
}
