import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { api } from "@/lib/api";
import type { Invitation } from "@/lib/types";
import { Button, Empty, ErrorText, Field, Loading, Screen, SectionHeader, Subtitle, TextButton, Title } from "@/components/ui";
import { colors, radius, spacing } from "@/theme/tokens";

function label(status: Invitation["status"]) { return status === "PENDING" ? "Pendente" : status === "ACCEPTED" ? "Aceito" : status === "EXPIRED" ? "Expirado" : "Cancelado"; }

export default function InvitationsScreen() {
  const router=useRouter();
  const [offset,setOffset]=useState(0);
  const pageSize=20;
  const [items, setItems] = useState<Invitation[]>([]); const [email, setEmail] = useState(""); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(""); const [error, setError] = useState(""); const [message, setMessage] = useState("");
  const load = useCallback(async () => { setLoading(true); setError(""); try { setItems(await api<Invitation[]>(`/invitations?limit=${pageSize}&offset=${offset}`)); } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar os convites."); } finally { setLoading(false); } }, [offset]);
  useEffect(() => { void load(); }, [load]);
  async function invite() { if (!email.trim()) return; setBusy("new"); setError(""); setMessage(""); try { await api("/invitations", { method: "POST", body: JSON.stringify({ email: email.trim().toLowerCase() }) }); setEmail(""); setMessage("Convite criado e encaminhado para envio."); if (offset === 0) await load(); else setOffset(0); } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível enviar o convite."); } finally { setBusy(""); } }
  function confirmCancel(item: Invitation) { Alert.alert("Cancelar convite?", `O convite para ${item.email} deixará de poder ser aceito.`, [{ text: "Voltar", style: "cancel" }, { text: "Cancelar convite", style: "destructive", onPress: () => void cancel(item.id) }]); }
  async function cancel(id: string) { setBusy(id); setError(""); try { await api<void>(`/invitations/${id}`, { method: "DELETE" }); await load(); } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível cancelar o convite."); } finally { setBusy(""); } }
  if (loading) return <Loading />;
  return <Screen>
    <Title>Convites</Title><Subtitle>O vínculo começa somente quando a pessoa aceita o convite.</Subtitle>
    <View style={styles.composer}><Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="paciente@exemplo.com" /><Button disabled={!email.trim() || busy === "new"} onPress={() => void invite()}>{busy === "new" ? "Enviando…" : "Enviar convite"}</Button>{message ? <Text style={styles.success}>{message}</Text> : null}</View>
    {error ? <ErrorText message={error} /> : null}
    <SectionHeader title="Enviados" />
    {items.length === 0 ? <Empty title="Nenhum convite" description="Os convites enviados aparecerão aqui." /> : <View style={styles.list}>{items.map((item) => <View key={item.email} style={styles.row}><View style={styles.copy}><Text style={styles.email}>{item.email}</Text><Text style={styles.meta}>{label(item.status)} · {new Date(item.updatedAt).toLocaleDateString("pt-BR")}</Text></View>{item.patientId ? <TextButton onPress={() => router.push({pathname:"/patients/[id]",params:{id:item.patientId!}})}>Ver paciente</TextButton> : item.status === "PENDING" ? <TextButton danger disabled={busy === item.id} onPress={() => confirmCancel(item)}>Cancelar</TextButton> : <TextButton onPress={()=>setEmail(item.email)}>Novo convite</TextButton>}</View>)}</View>}
    <View style={{flexDirection:"row",justifyContent:"space-between"}}><TextButton disabled={offset===0} onPress={()=>setOffset(Math.max(0,offset-pageSize))}>Anterior</TextButton><TextButton disabled={items.length<pageSize} onPress={()=>setOffset(offset+pageSize)}>Próxima</TextButton></View>
  </Screen>;
}

const styles = StyleSheet.create({ composer: { gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }, success: { color: colors.positive, fontSize: 13, lineHeight: 18 }, list: { borderTopWidth: 1, borderTopColor: colors.border }, row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border }, copy: { flex: 1, gap: 2 }, email: { color: colors.text, fontSize: 14, fontWeight: "700" }, meta: { color: colors.textMuted, fontSize: 12 } });
