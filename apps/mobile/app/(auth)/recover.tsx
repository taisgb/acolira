import { useState } from "react";
import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { Button, ErrorText, Field, Screen, Subtitle, TextButton, Title } from "@/components/ui";
import { publicApi } from "@/lib/api";
import { colors, radius, spacing } from "@/theme/tokens";

export default function RecoverScreen() {
  const [email, setEmail] = useState(""); const [sent, setSent] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function submit() { setBusy(true); setError(""); try { await publicApi<void>("/auth/password-recovery/request",
    { method: "POST", body: JSON.stringify({ email: email.trim().toLowerCase() }) }); setSent(true); } catch (e)
    { setError(e instanceof Error ? e.message : "Não foi possível enviar a solicitação."); } finally { setBusy(false); } }
  return <Screen>
    <TextButton onPress={() => router.replace("/(auth)/login")}>← Voltar ao login</TextButton>
    <Title>Recuperar acesso</Title>
    <Subtitle>{sent ? "Se a conta estiver elegível, as instruções serão enviadas para o e-mail informado." : "Informe o e-mail usado no Acolira."}</Subtitle>
    <View style={styles.card}>
      {!sent ? <><Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />{error ? <ErrorText message={error} /> : null}<Button onPress={submit} disabled={busy || !email}>{busy ? "Enviando…" : "Enviar instruções"}</Button></> : <View style={styles.success}><Text style={styles.successMark}>✓</Text><Text style={styles.successTitle}>Solicitação recebida</Text><Text style={styles.successCopy}>Confira sua caixa de entrada e também a pasta de spam.</Text></View>}
    </View>
  </Screen>;
}

const styles = StyleSheet.create({
  card: { gap: spacing.md, padding: spacing.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg },
  success: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm },
  successMark: { width: 42, height: 42, textAlign: "center", textAlignVertical: "center", borderRadius: 21, backgroundColor: colors.primaryFaint, color: colors.primary, fontSize: 22, fontWeight: "800" },
  successTitle: { color: colors.text, fontSize: 17, fontWeight: "700" },
  successCopy: { color: colors.textMuted, fontSize: 14, textAlign: "center", lineHeight: 20 },
});
