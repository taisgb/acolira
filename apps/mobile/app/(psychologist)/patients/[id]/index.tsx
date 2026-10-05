import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { analyticsRange, dateTime, sessionStatus } from "@/lib/psychologist";
import type { Analytics, EmotionalRecord, Emotion, PatientSummary, SessionItem, ToolAssignment, ToolSessionSummary } from "@/lib/types";
import { Button, Card, Empty, ErrorText, Loading, Screen, Subtitle, Title, uiStyles } from "@/components/ui";
import { colors, spacing } from "@/theme/tokens";

export default function PatientOverview() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [patient, setPatient] = useState<PatientSummary | null>(null);
  const [records, setRecords] = useState<EmotionalRecord[]>([]);
  const [items, setItems] = useState<SessionItem[]>([]);
  const [assignments, setAssignments] = useState<ToolAssignment[]>([]);
  const [sessions, setSessions] = useState<ToolSessionSummary[]>([]);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [emotions, setEmotions] = useState<Emotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true); setError("");
    try {
      const range = analyticsRange(30);
      const [patients, recordRows, itemRows, assignmentRows, sessionRows, analyticRows, emotionRows] = await Promise.all([
        api<PatientSummary[]>("/psychologist/patients?limit=100&offset=0"),
        api<EmotionalRecord[]>(`/psychologist/patients/${id}/emotional-records?limit=5&offset=0`),
        api<SessionItem[]>(`/psychologist/patients/${id}/session-items?limit=5&offset=0`),
        api<ToolAssignment[]>(`/psychologist/patients/${id}/tool-assignments?limit=20&offset=0`).catch(() => []),
        api<ToolSessionSummary[]>(`/psychologist/patients/${id}/tool-sessions?limit=20&offset=0`).catch(() => []),
        api<Analytics>(`/psychologist/patients/${id}/analytics/summary?from=${range.from}&to=${range.to}`).catch(() => null),
        api<Emotion[]>("/emotions"),
      ]);
      setPatient(patients.find((row) => row.id === id) ?? null); setRecords(recordRows); setItems(itemRows); setAssignments(assignmentRows); setSessions(sessionRows); setAnalytics(analyticRows); setEmotions(emotionRows);
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar o acompanhamento."); }
    finally { setLoading(false); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  const emotionById = useMemo(() => new Map(emotions.map((emotion) => [emotion.id, emotion.name])), [emotions]);
  function endRelationship() {
    if (!patient) return;
    Alert.alert("Encerrar vínculo?", "Após o encerramento, você deixa de acessar os dados do paciente. O paciente mantém a própria conta e seus registros.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Encerrar vínculo", style: "destructive", onPress: () => void endNow() },
    ]);
  }
  async function endNow() {
    if (!patient) return;
    setBusy(true); setError("");
    try { await api(`/relationships/${patient.relationshipId}/end`, { method: "POST" }); router.replace("/(psychologist)/(tabs)/patients"); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível encerrar o vínculo."); }
    finally { setBusy(false); }
  }
  if (loading) return <Loading />;
  if (!patient) return <Screen><Button variant="secondary" onPress={() => router.back()}>Voltar</Button><Empty title="Paciente indisponível" description="O vínculo pode ter sido encerrado ou você não possui mais acesso." /></Screen>;
  const activeAssignments = assignments.filter((row) => row.status === "ACTIVE").length;
  const inProgress = sessions.filter((row) => row.status === "IN_PROGRESS").length;
  return <Screen>
    <Pressable onPress={() => router.back()}><Text style={{ color: colors.primary, fontWeight: "700" }}>← Pacientes</Text></Pressable>
    <Title>{patient.displayName}</Title><Subtitle>Somente conteúdos autorizados pelo vínculo e pelas regras de histórico.</Subtitle>
    {error ? <ErrorText message={error} /> : null}
    <View style={{ flexDirection: "row", gap: spacing.sm }}>
      <View style={{ flex: 1 }}><Card><Text style={uiStyles.cardTitle}>{analytics?.summary.recordCount ?? "—"}</Text><Text style={uiStyles.muted}>registros / 30 dias</Text></Card></View>
      <View style={{ flex: 1 }}><Card><Text style={uiStyles.cardTitle}>{analytics?.summary.meanIntensity?.toFixed(1) ?? "—"}</Text><Text style={uiStyles.muted}>intensidade média</Text></Card></View>
    </View>
    {analytics && (!analytics.window.historyComplete || !analytics.window.periodComplete) ? <Card><Text style={uiStyles.muted}>O período possui histórico parcial ou dias ainda em andamento. Considere apenas os registros disponíveis.</Text></Card> : null}
    <Pressable onPress={() => router.push({ pathname: "/patients/[id]/history", params: { id } })}><Card><Text style={uiStyles.cardTitle}>Registros emocionais</Text>{records.length === 0 ? <Text style={uiStyles.muted}>Nenhum registro disponível.</Text> : records.slice(0, 3).map((record) => <Text key={record.id}>{emotionById.get(record.emotionId) ?? "Emoção"} · {record.intensity}/5 · {dateTime(record.occurredAt)}</Text>)}<Text style={{ color: colors.primary, fontWeight: "700" }}>Ver histórico →</Text></Card></Pressable>
    <Pressable onPress={() => router.push({ pathname: "/patients/[id]/session-items", params: { id } })}><Card><Text style={uiStyles.cardTitle}>Para falar na próxima sessão</Text>{items.length === 0 ? <Text style={uiStyles.muted}>Nenhum item disponível.</Text> : <Text style={uiStyles.muted}>{items.length} item(ns) recente(s), incluindo texto ou áudio compartilhado.</Text>}<Text style={{ color: colors.primary, fontWeight: "700" }}>Ver itens →</Text></Card></Pressable>
    <Pressable onPress={() => router.push({ pathname: "/patients/[id]/analytics", params: { id } })}><Card><Text style={uiStyles.cardTitle}>Indicadores</Text><Text style={uiStyles.muted}>Frequência, intensidade média e distribuição descritiva.</Text><Text style={{ color: colors.primary, fontWeight: "700" }}>Abrir indicadores →</Text></Card></Pressable>
    <Pressable onPress={() => router.push({ pathname: "/patients/[id]/tools", params: { id } })}><Card><Text style={uiStyles.cardTitle}>Ferramentas</Text><Text style={uiStyles.muted}>{activeAssignments} indicação(ões) ativa(s) · {inProgress} atividade(s) em andamento</Text><Text style={{ color: colors.primary, fontWeight: "700" }}>Acompanhar atividades →</Text></Card></Pressable>
    <Card><Text style={uiStyles.cardTitle}>Vínculo</Text><Text style={uiStyles.muted}>Encerrar o vínculo remove seu acesso futuro aos dados deste paciente.</Text><Button variant="danger" disabled={busy} onPress={endRelationship}>{busy ? "Encerrando…" : "Encerrar vínculo"}</Button></Card>
  </Screen>;
}
