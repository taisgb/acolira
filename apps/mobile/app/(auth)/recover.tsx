import { useState } from "react";
import { router } from "expo-router";
import { Button, ErrorText, Field, Screen, Subtitle, Title } from "@/components/ui";
import { publicApi } from "@/lib/api";

export default function RecoverScreen() {
  const [email, setEmail] = useState(""); const [sent, setSent] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function submit() { setBusy(true); setError(""); try { await publicApi<void>("/auth/password-recovery/request", { method: "POST", body: JSON.stringify({ email: email.trim().toLowerCase() }) }); setSent(true); } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível enviar a solicitação."); } finally { setBusy(false); } }
  return <Screen>
    <Title>Recuperar acesso</Title>
    <Subtitle>{sent ? "Se a conta estiver elegível, você receberá as instruções por e-mail." : "Informe o e-mail usado no Acolira."}</Subtitle>
    {!sent ? <><Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />{error ? <ErrorText message={error} /> : null}<Button onPress={submit} disabled={busy || !email}>{busy ? "Enviando…" : "Enviar instruções"}</Button></> : null}
    <Button variant="secondary" onPress={() => router.replace("/(auth)/login")}>Voltar ao login</Button>
  </Screen>;
}
