import { useCallback, useEffect, useState } from "react";
import { Alert, Text } from "react-native";
import { api } from "@/lib/api";
import type { Invitation } from "@/lib/types";
import { Button, Card, Empty, ErrorText, Field, Loading, Screen, Subtitle, Title, uiStyles } from "@/components/ui";

function label(status: Invitation["status"]) {
  return status === "PENDING" ? "Pendente" : status === "ACCEPTED" ? "Aceito" : status === "EXPIRED" ? "Expirado" : "Cancelado";
}

export default function InvitationsScreen() {
  const [items, setItems] = useState<Invitation[]>([]);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setItems(await api<Invitation[]>("/invitations?limit=100&offset=0")); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar os convites."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function invite() {
    if (!email.trim()) return;
    setBusy("new"); setError(""); setMessage("");
    try { await api("/invitations", { method: "POST", body: JSON.stringify({ email: email.trim().toLowerCase() }) }); setEmail(""); setMessage("Convite criado e encaminhado para envio."); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível enviar o convite."); }
    finally { setBusy(""); }
  }
  function confirmCancel(item: Invitation) {
    Alert.alert("Cancelar convite?", `O convite para ${item.email} deixará de poder ser aceito.`, [
      { text: "Voltar", style: "cancel" },
      { text: "Cancelar convite", style: "destructive", onPress: () => void cancel(item.id) },
    ]);
  }
  async function cancel(id: string) {
    setBusy(id); setError("");
    try { await api<void>(`/invitations/${id}`, { method: "DELETE" }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível cancelar o convite."); }
    finally { setBusy(""); }
  }
  if (loading) return <Loading />;
  return <Screen>
    <Title>Convites</Title>
    <Subtitle>O vínculo começa somente quando o paciente aceita o convite.</Subtitle>
    <Card><Field label="E-mail do paciente" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="paciente@exemplo.com" />
      <Button disabled={!email.trim() || busy === "new"} onPress={() => void invite()}>{busy === "new" ? "Enviando…" : "Enviar convite"}</Button>
      {message ? <Text style={{ color: "#3F6E5D" }}>{message}</Text> : null}
    </Card>
    {error ? <ErrorText message={error} /> : null}
    {items.length === 0 ? <Empty title="Nenhum convite" description="Os convites enviados aparecerão aqui." /> : items.map((item) => <Card key={item.id}>
      <Text style={uiStyles.cardTitle}>{item.email}</Text><Text style={uiStyles.muted}>{label(item.status)} · enviado em {new Date(item.createdAt).toLocaleDateString("pt-BR")}</Text>
      {item.status === "PENDING" ? <Button variant="secondary" disabled={busy === item.id} onPress={() => confirmCancel(item)}>Cancelar convite</Button> : null}
    </Card>)}
  </Screen>;
}
