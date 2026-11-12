import { useEffect, useState, useSyncExternalStore } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ActivityIndicator, Linking, StyleSheet, Text, View } from "react-native";
import { Redirect, router } from "expo-router";

import { api, ApiError } from "@/lib/api";
import { Button, ErrorText, Loading, Screen } from "@/shared/ui";
import { useAuth } from "@/providers/auth-provider";
import { defaultSpacePalette } from "@/features/professional-space/model/professional-space";
import { useProfessionalVisualTheme } from "@/features/professional-space/model/use-professional-visual-theme";
import { colors, radius, spacing } from "@/theme/tokens";
import {
  describeEmailChangeConfirmFailure,
  emailChangeBrowserHint,
  emailChangeConfirmDetails,
  emailChangeConfirmedMessage,
  emailChangeConfirmIntro,
  emailChangeInvalidLinkMessage,
} from "@/features/account/email-change/model/confirm";
import {
  acceptEmailChangeUrl,
  clearPendingEmailChangeToken,
  getPendingEmailChangeToken,
  subscribePendingEmailChangeToken,
} from "@/features/account/email-change/model/pending-token";

type Phase = "idle" | "busy" | "done";

/** Tela de confirmação: nunca confirma sozinha; só o toque em "Confirmar" chama a API. O token vive apenas em memória. */
export default function ConfirmEmailChangeScreen() {
  const { user, loading, logout } = useAuth();
  const theme = useProfessionalVisualTheme();
  const accent = user?.role === "PSYCHOLOGIST" ? theme.strong : defaultSpacePalette.strong;
  const token = useSyncExternalStore(subscribePendingEmailChangeToken, getPendingEmailChangeToken, getPendingEmailChangeToken);
  const [checked, setChecked] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [failure, setFailure] = useState("");
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    let active = true;
    // Partida a frio: a URL inicial pode chegar aqui antes do observador da raiz.
    void Linking.getInitialURL()
      .then((url) => { if (active) acceptEmailChangeUrl(url); })
      .catch(() => undefined)
      .finally(() => { if (active) setChecked(true); });
    return () => { active = false; };
  }, []);

  const leave = () => {
    clearPendingEmailChangeToken();
    router.replace("/");
  };

  async function confirm() {
    const current = getPendingEmailChangeToken();
    if (!current || phase === "busy") return;
    setFailure("");
    setPhase("busy");
    try {
      await api("/me/email-change/confirm", { method: "POST", body: JSON.stringify({ token: current }) });
      clearPendingEmailChangeToken();
      setPhase("done");
      // A API revogou todas as sessões: encerra a sessão local.
      void logout().catch(() => undefined);
    } catch (cause) {
      const failed = describeEmailChangeConfirmFailure(cause instanceof ApiError ? cause : null);
      setPhase("idle");
      if (failed.kind === "invalid") { clearPendingEmailChangeToken(); setInvalid(true); return; }
      setFailure(failed.message);
      if (failed.kind === "session") void logout().catch(() => undefined); // token segue em memória; reentrar volta aqui
    }
  }

  if (phase === "done") {
    return (
      <Screen edges={["top", "left", "right", "bottom"]}>
        <View style={styles.notice} accessibilityLiveRegion="polite">
          <Ionicons name="checkmark-circle-outline" size={24} color={accent} />
          <Text accessibilityRole="header" style={styles.noticeTitle}>E-mail alterado</Text>
          <Text style={styles.noticeText}>{emailChangeConfirmedMessage}</Text>
          <Button accentColor={accent} onPress={() => router.replace("/(auth)/login")}>Ir para o login</Button>
        </View>
      </Screen>
    );
  }
  if (loading || !checked) return <Loading />;
  // Sem sessão: segue ao login mantendo o token em memória; ao autenticar, o início do app retorna a esta tela.
  if (!user && token && !invalid) return <Redirect href="/(auth)/login" />;

  if (invalid || !token) {
    return (
      <Screen edges={["top", "left", "right", "bottom"]}>
        <Text accessibilityRole="header" style={styles.title}>Confirmar novo e-mail</Text>
        <View accessibilityLiveRegion="assertive"><ErrorText message={emailChangeInvalidLinkMessage} /></View>
        <Text style={styles.description}>{emailChangeBrowserHint}</Text>
        <Button variant="secondary" accentColor={accent} onPress={leave}>Voltar ao início</Button>
      </Screen>
    );
  }

  return (
    <Screen edges={["top", "left", "right", "bottom"]}>
      <Text accessibilityRole="header" style={styles.title}>Confirmar novo e-mail</Text>
      <Text style={styles.description}>{emailChangeConfirmIntro}</Text>
      <View style={styles.notice}>
        {emailChangeConfirmDetails.map((line) => <Text key={line} style={styles.noticeText}>{line}</Text>)}
      </View>
      {failure ? <View accessibilityLiveRegion="assertive"><ErrorText message={failure} /></View> : null}
      <Button accentColor={accent} disabled={phase === "busy"} onPress={() => void confirm()}>
        {phase === "busy" ? "Confirmando..." : "Confirmar"}
      </Button>
      {phase === "busy" ? (
        <View style={styles.busy} accessibilityLiveRegion="polite" accessibilityLabel="Confirmando novo e-mail">
          <ActivityIndicator color={accent} />
        </View>
      ) : null}
      <Button variant="secondary" accentColor={accent} disabled={phase === "busy"} onPress={leave}>Cancelar</Button>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 26, lineHeight: 32, fontWeight: "700", color: colors.text, letterSpacing: -0.5 },
  description: { fontSize: 15, lineHeight: 22, color: colors.textMuted },
  busy: { alignItems: "center", paddingVertical: spacing.xs },
  notice: { gap: spacing.sm, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md },
  noticeTitle: { fontSize: 17, fontWeight: "700", color: colors.text },
  noticeText: { fontSize: 14, lineHeight: 21, color: colors.textMuted },
});
