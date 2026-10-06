import { useState } from "react";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Button, ErrorText, Field, Screen, Subtitle, Title } from "@/components/ui";
import { publicApi } from "@/lib/api";
import { colors, radius, spacing } from "@/theme/tokens";

type RegistrationRole = "PATIENT" | "PSYCHOLOGIST";

const roleOptions: { value: RegistrationRole; title: string; description: string }[] = [
  {
    value: "PATIENT",
    title: "Paciente",
    description: "Acesso gratuito para registrar emoções, acompanhar atividades e compartilhar informações do acompanhamento.",
  },
  {
    value: "PSYCHOLOGIST",
    title: "Profissional de psicologia",
    description: "Acompanhe pacientes, envie convites e acesse os recursos disponíveis para sua conta.",
  },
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
    setBusy(true);
    setError("");
    try {
      await publicApi<void>("/auth/register", {
        method: "POST",
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
          role,
          displayName: name.trim(),
        }),
      });
      router.replace({ pathname: "/(auth)/login", params: { registered: "1" } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível criar a conta.");
    } finally {
      setBusy(false);
    }
  }

  return <Screen>
    <Title>Criar conta</Title>
    <Subtitle>Primeiro, escolha como você vai usar o Acolira.</Subtitle>

    <View style={styles.roleList}>
      {roleOptions.map((option) => {
        const selected = role === option.value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => { setRole(option.value); setError(""); }}
            style={({ pressed }) => [styles.roleCard, selected && styles.roleCardSelected, pressed && styles.roleCardPressed]}
          >
            <View style={[styles.radio, selected && styles.radioSelected]}>{selected ? <View style={styles.radioDot} /> : null}</View>
            <View style={styles.roleCopy}>
              <Text style={styles.roleTitle}>{option.title}</Text>
              <Text style={styles.roleDescription}>{option.description}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>

    {role ? <>
      <Text style={styles.sectionLabel}>{role === "PATIENT" ? "Cadastro de paciente" : "Cadastro profissional"}</Text>
      <Field label="Nome" value={name} onChangeText={setName} autoComplete="name" />
      <Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <Field label="Senha" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
      <Subtitle>Use pelo menos 12 caracteres.</Subtitle>
      {error ? <ErrorText message={error} /> : null}
      <Button onPress={submit} disabled={busy || !name.trim() || !email.trim() || password.length < 12}>
        {busy ? "Criando…" : "Criar conta"}
      </Button>
    </> : null}

    <Button variant="secondary" onPress={() => router.back()}>Voltar</Button>
  </Screen>;
}

const styles = StyleSheet.create({
  roleList: { gap: spacing.sm },
  roleCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  roleCardSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  roleCardPressed: { opacity: 0.86 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  radioSelected: { borderColor: colors.primary },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.primary },
  roleCopy: { flex: 1, gap: 4 },
  roleTitle: { color: colors.text, fontSize: 16, fontWeight: "700" },
  roleDescription: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  sectionLabel: { color: colors.text, fontSize: 15, fontWeight: "700", marginTop: spacing.xs },
});
