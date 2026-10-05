import { useState } from "react";
import { router } from "expo-router";
import { Button, ErrorText, Field, Screen, Subtitle, Title } from "@/components/ui";
import { publicApi } from "@/lib/api";

export default function RegisterScreen() {
  const [name, setName] = useState(""); const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function submit() {
    setBusy(true); setError("");
    try {
      await publicApi<void>("/auth/register", { method: "POST", body: JSON.stringify({ email: email.trim().toLowerCase(), password, role: "PATIENT", displayName: name.trim() }) });
      router.replace({ pathname: "/(auth)/login", params: { registered: "1" } });
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível criar a conta."); }
    finally { setBusy(false); }
  }
  return <Screen>
    <Title>Criar conta</Title><Subtitle>O paciente nunca paga para utilizar o Acolira.</Subtitle>
    <Field label="Nome" value={name} onChangeText={setName} autoComplete="name" />
    <Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
    <Field label="Senha" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
    <Subtitle>Use pelo menos 12 caracteres.</Subtitle>
    {error ? <ErrorText message={error} /> : null}
    <Button onPress={submit} disabled={busy || !name.trim() || !email || password.length < 12}>{busy ? "Criando…" : "Criar conta"}</Button>
    <Button variant="secondary" onPress={() => router.back()}>Voltar</Button>
  </Screen>;
}
