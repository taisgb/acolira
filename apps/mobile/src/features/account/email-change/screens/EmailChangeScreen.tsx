import { useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";

import { api, ApiError } from "@/lib/api";
import { Button, ErrorText, Field, Screen } from "@/shared/ui";
import { useAuth } from "@/providers/auth-provider";
import { colors, radius, spacing } from "@/theme/tokens";
import {
  describeEmailChangeFailure,
  emailChangeSuccessDetails,
  emailChangeSuccessMessage,
  validateEmailChange,
  type EmailChangeErrors,
} from "@/features/account/email-change/model/email-change";

type Props = { accent: string; fallbackRoute: string };

/** Solicitação de troca de e-mail, compartilhada entre paciente e psicóloga. `accent` vem do tema do papel. */
export function EmailChangeScreen({ accent, fallbackRoute }: Props) {
  const { user, logout } = useAuth();
  const [newEmail, setNewEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<EmailChangeErrors>({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const back = () => (router.canGoBack() ? router.back() : router.replace(fallbackRoute as never));

  async function submit() {
    if (busy) return;
    setFailure("");
    const result = validateEmailChange({ currentEmail: user?.email ?? "", newEmail, password });
    setErrors(result.errors);
    if (!result.valid) return;
    setBusy(true);
    try {
      await api("/me/email-change/request", {
        method: "POST",
        body: JSON.stringify({ currentPassword: password, newEmail: result.value.newEmail }),
      });
      setPassword("");
      setNewEmail("");
      setSent(true);
    } catch (cause) {
      const failed = cause instanceof ApiError ? describeEmailChangeFailure(cause) : describeEmailChangeFailure(null);
      setFailure(failed.message);
      if (failed.kind === "password") setPassword("");
      if (failed.kind === "session") void logout().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges={["top", "left", "right", "bottom"]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={back} hitSlop={8} style={styles.back}>
        <Ionicons name="chevron-back" size={22} color={accent} />
        <Text style={[styles.backText, { color: accent }]}>Voltar</Text>
      </Pressable>
      <Text accessibilityRole="header" style={styles.title}>Alterar e-mail</Text>
      <Text style={styles.description}>
        Use outro endereço para acessar o Acolira. Por segurança, pedimos sua senha atual e confirmamos o novo endereço por e-mail.
      </Text>

      {sent ? (
        <View style={styles.notice} accessibilityLiveRegion="polite">
          <Ionicons name="mail-outline" size={22} color={accent} />
          <Text accessibilityRole="header" style={styles.noticeTitle}>Solicitação recebida</Text>
          <Text style={styles.noticeText}>{emailChangeSuccessMessage}</Text>
          {emailChangeSuccessDetails.map((line) => (
            <Text key={line} style={styles.noticeText}>{line}</Text>
          ))}
          <Button variant="secondary" accentColor={accent} onPress={back}>Voltar ao perfil</Button>
        </View>
      ) : (
        <View style={styles.form}>
          <View style={styles.current}>
            <Text style={styles.currentLabel}>E-mail atual</Text>
            <Text style={styles.currentValue} accessibilityLabel={`E-mail atual: ${user?.email ?? "não informado"}`}>
              {user?.email ?? "Não informado"}
            </Text>
          </View>
          <Field
            label="Novo e-mail"
            accessibilityLabel="Novo e-mail"
            value={newEmail}
            onChangeText={setNewEmail}
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={254}
            editable={!busy}
            returnKeyType="next"
          />
          {errors.newEmail ? <ErrorText message={errors.newEmail} /> : null}
          <Field
            label="Senha atual"
            accessibilityLabel="Senha atual"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            textContentType="password"
            autoComplete="current-password"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={128}
            editable={!busy}
            returnKeyType="done"
            onSubmitEditing={() => void submit()}
          />
          {errors.password ? <ErrorText message={errors.password} /> : null}
          {failure ? <View accessibilityLiveRegion="assertive"><ErrorText message={failure} /></View> : null}
          <Button accentColor={accent} disabled={busy} onPress={() => void submit()}>
            {busy ? "Enviando..." : "Enviar link de confirmação"}
          </Button>
          {busy ? (
            <View style={styles.busy} accessibilityLiveRegion="polite" accessibilityLabel="Enviando solicitação">
              <ActivityIndicator color={accent} />
            </View>
          ) : null}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", minHeight: 44, alignSelf: "flex-start" },
  backText: { fontSize: 15, fontWeight: "600" },
  title: { fontSize: 26, lineHeight: 32, fontWeight: "700", color: colors.text, letterSpacing: -0.5 },
  description: { fontSize: 15, lineHeight: 22, color: colors.textMuted },
  form: { gap: spacing.sm },
  current: { backgroundColor: colors.surfaceMuted, borderRadius: radius.sm, padding: spacing.md, gap: 2 },
  currentLabel: { fontSize: 12, fontWeight: "600", color: colors.textMuted },
  currentValue: { fontSize: 16, color: colors.text },
  busy: { alignItems: "center", paddingVertical: spacing.xs },
  notice: { gap: spacing.sm, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md },
  noticeTitle: { fontSize: 17, fontWeight: "700", color: colors.text },
  noticeText: { fontSize: 14, lineHeight: 21, color: colors.textMuted },
});
