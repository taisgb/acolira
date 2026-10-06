import { useState } from "react";
import { Link, router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { Brand, Button, ErrorText, Field, Screen, Subtitle, Title } from "@/components/ui";
import { useAuth } from "@/providers/auth-provider";
import { readPendingInvitation } from "@/lib/pending-actions";
import { colors, radius, spacing } from "@/theme/tokens";

export default function LoginScreen() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    setBusy(true); setError("");
    try {
      await login(email, password);
      const pendingInvite = await readPendingInvitation();
      router.replace(pendingInvite ? "/invite" : "/");
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível entrar."); }
    finally { setBusy(false); }
  }

  return <Screen>
    <View style={styles.hero}>
      <Brand />
      <View style={styles.heroCopy}>
        <Text style={styles.eyebrow}>ACOMPANHAMENTO EMOCIONAL</Text>
        <Title>Seu espaço no Acolira</Title>
        <Subtitle>Entre para registrar, acompanhar ou cuidar do seu espaço profissional.</Subtitle>
      </View>
    </View>

    <View style={styles.formCard}>
      <Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <Field label="Senha" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" />
      {error ? <ErrorText message={error} /> : null}
      <Button onPress={submit} disabled={busy || !email || !password}>{busy ? "Entrando…" : "Entrar"}</Button>
      <Link href="/(auth)/recover" style={styles.link}>Esqueci minha senha</Link>
    </View>

    <View style={styles.accountPrompt}>
      <Text style={styles.promptText}>Ainda não tem uma conta?</Text>
      <Link href="/(auth)/register" style={styles.linkStrong}>Criar conta</Link>
    </View>
  </Screen>;
}

const styles = StyleSheet.create({
  hero: { gap: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.sm },
  heroCopy: { gap: spacing.xs },
  eyebrow: { color: colors.primary, fontSize: 11, fontWeight: "800", letterSpacing: 1.25 },
  formCard: { gap: spacing.md, padding: spacing.lg, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border },
  link: { color: colors.primary, fontSize: 14, fontWeight: "600", alignSelf: "center" },
  accountPrompt: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6, paddingTop: spacing.xs },
  promptText: { color: colors.textMuted, fontSize: 14 },
  linkStrong: { color: colors.primary, fontSize: 14, fontWeight: "800" },
});
