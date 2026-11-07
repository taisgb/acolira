import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from "react";
import { Alert, AppState } from "react-native";
import { api } from "@/lib/api";
import { OnboardingFlow, type OnboardingRole, type OnboardingStage } from "@/features/onboarding/components/OnboardingFlow";
import { guidancePreferenceKey, hidePresentation, introPreferenceKey, isPresentationHidden } from "@/features/onboarding/model/onboarding-preferences";
import { defaultSpacePalette, paletteForTheme } from "@/features/professional-space/model/professional-space";
import type { ProfessionalSpace, Relationship } from "@/lib/types";
import { useAuth } from "@/providers/auth-provider";
import { useProfessionalSpace } from "@/providers/professional-space-provider";

type OnboardingControls = {
  openIntro(): void;
  openGuidance(): void;
  hasGuidance: boolean;
};

const Context = createContext<OnboardingControls>({ openIntro() {}, openGuidance() {}, hasGuidance: false });

export function useOnboarding() {
  return useContext(Context);
}

/** Deve ficar dentro de ProfessionalSpaceProvider, jamais fora dele. */
export function PatientOnboardingCoordinator({ children }: PropsWithChildren) {
  const { user } = useAuth();
  const { space, palette, loading } = useProfessionalSpace();
  const [stage, setStage] = useState<OnboardingStage>(null);
  const [relationshipId, setRelationshipId] = useState<string | null>(null);
  const checkedIntro = useRef<string | null>(null);
  const ignoredGuidanceForSession = useRef(new Set<string>());
  const stageRef = useRef<OnboardingStage>(null);

  const changeStage = useCallback((next: OnboardingStage) => { stageRef.current = next; setStage(next); }, []);
  const guidanceKey = user && relationshipId ? guidancePreferenceKey(user.id, relationshipId) : null;

  const prepareGuidance = useCallback(async () => {
    if (!user || !space?.guidance?.trim()) return;
    let id: string | null = null;
    try {
      const relations = await api<Relationship[]>("/relationships?limit=100");
      id = relations.find((relation) => relation.status === "ACTIVE")?.id ?? null;
    } catch {
      // Sem vínculo validado não registramos uma preferência global ou ambígua.
      return;
    }
    if (!id) return;
    setRelationshipId(id);
    const key = guidancePreferenceKey(user.id, id);
    if (ignoredGuidanceForSession.current.has(key)) return;
    if (!(await isPresentationHidden(key)) && !stageRef.current) changeStage("guidance");
  }, [user?.id, space?.guidance, changeStage]);

  useEffect(() => {
    if (!user || loading) return;
    let cancelled = false;
    const key = introPreferenceKey("PATIENT", user.id);
    void (async () => {
      if (checkedIntro.current !== key) {
        const hidden = await isPresentationHidden(key);
        if (cancelled) return;
        checkedIntro.current = key;
        if (!hidden) { changeStage("intro"); return; }
      }
      if (cancelled || stageRef.current) return;
      await prepareGuidance();
    })();
    return () => { cancelled = true; };
  }, [user?.id, loading, space?.guidance, space?.hostname, changeStage, prepareGuidance]);

  const finishIntro = useCallback(async (hideFuture: boolean) => {
    if (!user) return;
    if (hideFuture) {
      try { await hidePresentation(introPreferenceKey("PATIENT", user.id)); }
      catch { Alert.alert("Preferência não salva", "A apresentação poderá aparecer novamente neste dispositivo."); }
    }
    changeStage(null);
    void prepareGuidance();
  }, [user?.id, changeStage, prepareGuidance]);

  const closeGuidance = useCallback(async (hideFuture: boolean) => {
    if (guidanceKey) {
      ignoredGuidanceForSession.current.add(guidanceKey);
      if (hideFuture) {
        try { await hidePresentation(guidanceKey); }
        catch { Alert.alert("Preferência não salva", "A orientação poderá aparecer novamente neste dispositivo."); }
      }
    }
    changeStage(null);
  }, [guidanceKey, changeStage]);

  const openIntro = useCallback(() => changeStage("intro"), [changeStage]);
  const openGuidance = useCallback(() => { if (space?.guidance?.trim()) changeStage("guidance"); }, [space?.guidance, changeStage]);
  const controls = useMemo(() => ({ openIntro, openGuidance, hasGuidance: Boolean(space?.guidance?.trim()) }), [openIntro, openGuidance, space?.guidance]);

  return (
    <Context.Provider value={controls}>
      {children}
      <OnboardingFlow
        role="PATIENT" stage={stage} userName={user?.displayName ?? ""}
        space={space} palette={palette}
        onClose={() => changeStage(null)}
        onFinishIntro={(hide) => { void finishIntro(hide); }}
        onCloseGuidance={(hide) => { void closeGuidance(hide); }}
      />
    </Context.Provider>
  );
}

export function PsychologistOnboardingCoordinator({ children }: PropsWithChildren) {
  const { user } = useAuth();
  const [space, setSpace] = useState<ProfessionalSpace | null>(null);
  const [spaceReady, setSpaceReady] = useState(false);
  const [stage, setStage] = useState<OnboardingStage>(null);
  const checkedIntro = useRef<string | null>(null);
  const palette = paletteForTheme(space?.accentTheme, space?.customColorEnabled ? space.accentHex : null);

  const refreshSpace = useCallback(async () => {
    try { setSpace(await api<ProfessionalSpace>("/me/professional-space")); }
    catch { setSpace(null); }
    finally { setSpaceReady(true); }
  }, []);

  useEffect(() => {
    void refreshSpace();
    const listener = AppState.addEventListener("change", (next) => { if (next === "active") void refreshSpace(); });
    return () => listener.remove();
  }, [refreshSpace]);

  useEffect(() => {
    if (!user || !spaceReady) return;
    let cancelled = false;
    const key = introPreferenceKey("PSYCHOLOGIST", user.id);
    if (checkedIntro.current === key) return;
    checkedIntro.current = key;
    void isPresentationHidden(key).then((hidden) => {
      if (!cancelled && !hidden) setStage("intro");
    });
    return () => { cancelled = true; };
  }, [user?.id, spaceReady]);

  const openIntro = useCallback(() => { void refreshSpace().then(() => setStage("intro")); }, [refreshSpace]);
  const finishIntro = useCallback(async (hideFuture: boolean) => {
    if (user && hideFuture) {
      try { await hidePresentation(introPreferenceKey("PSYCHOLOGIST", user.id)); }
      catch { Alert.alert("Preferência não salva", "A apresentação poderá aparecer novamente neste dispositivo."); }
    }
    setStage(null);
  }, [user?.id]);

  return (
    <Context.Provider value={{ openIntro, openGuidance() {}, hasGuidance: false }}>
      {children}
      <OnboardingFlow
        role="PSYCHOLOGIST" stage={stage} userName={user?.displayName ?? ""}
        professionalSpace={space} palette={space ? palette : defaultSpacePalette}
        onClose={() => setStage(null)}
        onFinishIntro={(hide) => { void finishIntro(hide); }}
        onCloseGuidance={() => setStage(null)}
      />
    </Context.Provider>
  );
}
