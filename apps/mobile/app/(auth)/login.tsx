import { useState } from "react";
import { Link, router } from "expo-router";
import { Text } from "react-native";
import { Brand, Button, ErrorText, Field, Screen, Subtitle, Title, uiStyles } from "@/components/ui";
import { useAuth } from "@/providers/auth-provider";
import { readPendingInvitation } from "@/lib/pending-actions";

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
    }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível entrar."); }
    finally { setBusy(false); }
  }

  return <Screen>
    <Brand />
    <Title>Bem-vinda</Title>
    <Subtitle>Acesse seu espaço no Acolira.</Subtitle>
    <Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
    <Field label="Senha" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" />
    {error ? <ErrorText message={error} /> : null}
    <Button onPress={submit} disabled={busy || !email || !password}>{busy ? "Entrando…" : "Entrar"}</Button>
    <Link href="/(auth)/recover" style={uiStyles.muted}>Esqueci minha senha</Link>
    <Link href="/(auth)/register" style={uiStyles.muted}>Criar conta</Link>
    <Text style={uiStyles.muted}>Contas administrativas usam o painel web protegido por MFA.</Text>
  </Screen>;
}
