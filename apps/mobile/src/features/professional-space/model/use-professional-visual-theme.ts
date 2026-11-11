import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { ApiError, api } from "@/lib/api";
import type { ProfessionalSpace } from "@/lib/types";
import { paletteForTheme } from "@/features/professional-space/model/professional-space";
import { useAuth } from "@/providers/auth-provider";

const INSTITUTIONAL = "#124D3C";
const INSTITUTIONAL_SOFT = "#E5F0E8";

type VisualTheme = {
  accountId: string;
  strong: string;
  soft: string;
  canPersonalize: boolean;
};

// Memória volátil por conta autenticada, sem AsyncStorage nem acesso a dados clínicos.
// Compartilhada entre Hoje e Atualizações para evitar verde institucional durante navegação.
let lastVerifiedTheme: VisualTheme | null = null;
let inFlight: { accountId: string; promise: Promise<VisualTheme> } | null = null;

function resolveTheme(accountId: string, space: ProfessionalSpace): VisualTheme {
  const palette = space.enabled && space.active
    ? paletteForTheme(
        space.accentTheme,
        space.customColorEnabled ? space.accentHex : null,
      )
    : null;

  return {
    accountId,
    canPersonalize: space.enabled === true,
    strong: palette?.strong ?? INSTITUTIONAL,
    soft: palette?.soft ?? INSTITUTIONAL_SOFT,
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
        return { accountId, strong: INSTITUTIONAL, soft: INSTITUTIONAL_SOFT, canPersonalize: false };
      }
      // Queda momentânea de rede: apenas a última cor confirmada NESTA conta.
      if (lastVerifiedTheme?.accountId === accountId) return lastVerifiedTheme;
      return { accountId, strong: INSTITUTIONAL, soft: INSTITUTIONAL_SOFT, canPersonalize: false };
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
    strong: current?.strong ?? INSTITUTIONAL,
    soft: current?.soft ?? INSTITUTIONAL_SOFT,
  };
}
