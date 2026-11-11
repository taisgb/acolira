import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { mobileProfessionalHomeGreen, mobileProfessionalHomeGreenSoft, paletteForHex } from "@acolira/design-tokens";
import { ApiError, api } from "@/lib/api";
import type { ProfessionalSpace } from "@/lib/types";
import { paletteForTheme } from "@/features/professional-space/model/professional-space";
import { useAuth } from "@/providers/auth-provider";


const INSTITUTIONAL = mobileProfessionalHomeGreen;
const INSTITUTIONAL_SOFT = mobileProfessionalHomeGreenSoft;

// Estado institucional: strong/soft permanecem os valores atuais da Home. Os tons que não existiam
// (pressed, faint, border) são derivados do hex institucional por paletteForHex, sem inventar cor
// (o hex já passa no limite de luminância, então a derivação parte do próprio verde institucional sem escurecê-lo).
const INSTITUTIONAL_DERIVED = paletteForHex(INSTITUTIONAL)!;

type VisualTheme = {
  accountId: string;
  strong: string;
  pressed: string;
  soft: string;
  faint: string;
  border: string;
  canPersonalize: boolean;
};

const INSTITUTIONAL_THEME_TONES = {
  strong: INSTITUTIONAL,
  pressed: INSTITUTIONAL_DERIVED.pressed,
  soft: INSTITUTIONAL_SOFT,
  faint: INSTITUTIONAL_DERIVED.faint,
  border: INSTITUTIONAL_DERIVED.border,
} as const;

// Memória volátil por conta autenticada, sem AsyncStorage nem acesso a dados clínicos.
// Compartilhada entre Hoje e Atualizações para evitar verde institucional durante navegação.
let lastVerifiedTheme: VisualTheme | null = null;
let inFlight: { accountId: string; promise: Promise<VisualTheme> } | null = null;

export function resolveTheme(accountId: string, space: ProfessionalSpace): VisualTheme {
  const palette = space.enabled && space.active
    ? paletteForTheme(
        space.accentTheme,
        space.customColorEnabled ? space.accentHex : null,
      )
    : null;

  return {
    accountId,
    canPersonalize: space.enabled === true,
    ...(palette
      ? { strong: palette.strong, pressed: palette.pressed, soft: palette.soft, faint: palette.faint, border: palette.border }
      : INSTITUTIONAL_THEME_TONES),
  };
}

function reloadTheme(accountId: string): Promise<VisualTheme> {
  if (inFlight?.accountId === accountId) return inFlight.promise;

  const promise = api<ProfessionalSpace>("/me/professional-space")
    .then((space) => {
      const verified = resolveTheme(accountId, space);
      lastVerifiedTheme = verified;
      return verified;
    })
    .catch((error: unknown) => {
      // A revogação explícita da permissão descarta imediatamente o tema.
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
        if (lastVerifiedTheme?.accountId === accountId) lastVerifiedTheme = null;
        return { accountId, ...INSTITUTIONAL_THEME_TONES, canPersonalize: false };
      }
      // Queda momentânea de rede: apenas a última cor confirmada NESTA conta.
      if (lastVerifiedTheme?.accountId === accountId) return lastVerifiedTheme;
      return { accountId, ...INSTITUTIONAL_THEME_TONES, canPersonalize: false };
    });

  inFlight = { accountId, promise };
  void promise.finally(() => {
    if (inFlight?.promise === promise) inFlight = null;
  });
  return promise;
}

/** Paleta única entre telas, com revalidação em foco e sem flash institucional. */
export function useProfessionalVisualTheme(refreshKey?: string) {
  const { user } = useAuth();
  const accountId = user?.role === "PSYCHOLOGIST" ? user.id : null;
  const [localTheme, setLocalTheme] = useState<VisualTheme | null>(() =>
    accountId && lastVerifiedTheme?.accountId === accountId ? lastVerifiedTheme : null,
  );

  useFocusEffect(useCallback(() => {
    if (!accountId) return;
    let active = true;
    if (lastVerifiedTheme?.accountId === accountId) {
      setLocalTheme(lastVerifiedTheme);
    }
    void reloadTheme(accountId).then((theme) => {
      if (active) setLocalTheme(theme);
    });
    return () => { active = false; };
  }, [accountId, refreshKey]));

  const current = accountId && localTheme?.accountId === accountId
    ? localTheme
    : accountId && lastVerifiedTheme?.accountId === accountId
      ? lastVerifiedTheme
      : null;

  return {
    ready: accountId !== null && current !== null,
    canPersonalize: current?.canPersonalize ?? false,
    strong: current?.strong ?? INSTITUTIONAL_THEME_TONES.strong,
    pressed: current?.pressed ?? INSTITUTIONAL_THEME_TONES.pressed,
    soft: current?.soft ?? INSTITUTIONAL_THEME_TONES.soft,
    faint: current?.faint ?? INSTITUTIONAL_THEME_TONES.faint,
    border: current?.border ?? INSTITUTIONAL_THEME_TONES.border,
  };
}
