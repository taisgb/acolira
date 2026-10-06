import { useState } from "react";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Button, ErrorText, Field, Screen, Subtitle, TextButton, Title } from "@/components/ui";
import { publicApi } from "@/lib/api";
import { colors, radius, spacing } from "@/theme/tokens";

type RegistrationRole = "PATIENT" | "PSYCHOLOGIST";

const roleOptions: { value: RegistrationRole; title: string; description: string; marker: string }[] = [
  { value: "PATIENT", title: "Paciente", description: "Registre emoções, acompanhe atividades e compartilhe informações do acompanhamento.", marker: "P" },
  { value: "PSYCHOLOGIST", title: "Profissional de psicologia", description: "Acompanhe pacientes, envie convites e acesse seu espaço profissional.", marker: "Ψ" },
];

export default function RegisterScreen() {
  const [role, setRole] = useState<RegistrationRole | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    if (!role) return;
    setBusy(true); setError("");
    try {
      await publicApi<void>("/auth/register", { method: "POST", body: JSON.stringify({ email: email.trim().toLowerCase(), password, role, displayName: name.trim() }) });
      router.replace({ pathname: "/(auth)/login", params: { registered: "1" } });
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível criar a conta."); }
    finally { setBusy(false); }
  }

  return <Screen>
    <TextButton onPress={() => role ? setRole(null) : router.back()}>← Voltar</TextButton>
    <View style={styles.heading}>
      <Title>{role ? (role === "PATIENT" ? "Criar conta de paciente" : "Criar conta profissional") : "Como você vai usar o Acolira?"}</Title>
      <Subtitle>{role ? "Preencha seus dados para continuar." : "Escolha o tipo de acesso. Você poderá usar a mesma conta no dispositivo compatível com seu perfil."}</Subtitle>
    </View>

    {!role ? <View style={styles.roleList}>
      {roleOptions.map((option) => <Pressable key={option.value} accessibilityRole="button" onPress={() => { setRole(option.value); setError(""); }} style={({ pressed }) => [styles.roleCard, pressed && styles.pressed]}>
        <View style={styles.marker}><Text style={styles.markerText}>{option.marker}</Text></View>
        <View style={styles.roleCopy}>
          <Text style={styles.roleTitle}>{option.title}</Text>
          <Text style={styles.roleDescription}>{option.description}</Text>
          {option.value === "PATIENT" ? <Text style={styles.freeLabel}>Acesso gratuito</Text> : null}
        </View>
        <Text style={styles.chevron}>›</Text>
      </Pressable>)}
    </View> : <View style={styles.formCard}>
      <Field label="Nome" value={name} onChangeText={setName} autoComplete="name" />
      <Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <Field label="Senha" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
      <Text style={styles.helper}>Use pelo menos 12 caracteres.</Text>
      {error ? <ErrorText message={error} /> : null}
      <Button onPress={submit} disabled={busy || !name.trim() || !email.trim() || password.length < 12}>{busy ? "Criando…" : "Criar conta"}</Button>
    </View>}
  </Screen>;
}

const styles = StyleSheet.create({
  heading: { gap: spacing.xs, marginBottom: spacing.xs },
  roleList: { gap: spacing.sm },
  roleCard: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.surface },
  marker: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primaryFaint, alignItems: "center", justifyContent: "center" },
  markerText: { color: colors.primary, fontSize: 18, fontWeight: "800" },
  roleCopy: { flex: 1, gap: 3 },
  roleTitle: { color: colors.text, fontSize: 16, fontWeight: "700" },
  roleDescription: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  freeLabel: { color: colors.positive, fontSize: 12, fontWeight: "700", marginTop: 2 },
  chevron: { color: colors.textSubtle, fontSize: 28, lineHeight: 30 },
  formCard: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  helper: { color: colors.textMuted, fontSize: 13, marginTop: -spacing.xs },
  pressed: { opacity: 0.76, transform: [{ scale: 0.99 }] },
});
