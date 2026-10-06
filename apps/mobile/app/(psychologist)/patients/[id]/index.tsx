import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { analyticsRange, dateTime } from "@/lib/psychologist";
import type { Analytics, EmotionalRecord, Emotion, PatientSummary, SessionItem, ToolAssignment, ToolSessionSummary } from "@/lib/types";
import { Button, Empty, ErrorText, Loading, Screen, Subtitle, Title } from "@/components/ui";
import { colors, radius, spacing } from "@/theme/tokens";

export default function PatientOverview() {
  const { id, mode } = useLocalSearchParams<{ id: string; mode?: string }>();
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
      setPatient(patients.find((row) => row.id === id) ?? null);
      setRecords(recordRows); setItems(itemRows); setAssignments(assignmentRows); setSessions(sessionRows); setAnalytics(analyticRows); setEmotions(emotionRows);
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
  const sessionMode = mode === "session";

  return (
    <Screen>
      <Pressable onPress={() => router.back()} style={styles.back}><Ionicons name="chevron-back" size={18} color={colors.primary} /><Text style={styles.backText}>{sessionMode ? "Sessão" : "Pacientes"}</Text></Pressable>

      <View style={styles.patientHeader}>
        <View style={styles.avatar}><Text style={styles.avatarText}>{patient.displayName.slice(0, 1).toUpperCase()}</Text></View>
        <View style={styles.patientCopy}>
          <Text style={styles.eyebrow}>{sessionMode ? "MODO SESSÃO" : "ACOMPANHAMENTO"}</Text>
          <Title>{patient.displayName}</Title>
          <Subtitle>{sessionMode ? "Consulte registros, assuntos compartilhados e atividades em uma única visão." : "Acompanhe registros, histórico, indicadores e ferramentas pelo celular."}</Subtitle>
        </View>
      </View>

      {error ? <ErrorText message={error} /> : null}

      {!sessionMode ? (
        <Pressable onPress={() => router.push({ pathname: "/patients/[id]", params: { id, mode: "session" } })} style={({ pressed }) => [styles.sessionCta, pressed && styles.pressed]}>
          <View style={styles.sessionCtaIcon}><Ionicons name="chatbubble-ellipses" size={19} color={colors.primary} /></View>
          <View style={styles.sessionCtaCopy}><Text style={styles.sessionCtaTitle}>Abrir modo sessão</Text><Text style={styles.sessionCtaMeta}>Visão concentrada para usar durante o atendimento</Text></View>
          <Ionicons name="arrow-forward" size={18} color={colors.primary} />
        </Pressable>
      ) : null}

      <View style={styles.metrics}>
        <View style={styles.metric}><Text style={styles.metricValue}>{analytics?.summary.recordCount ?? "—"}</Text><Text style={styles.metricLabel}>registros · 30 dias</Text></View>
        <View style={styles.metric}><Text style={styles.metricValue}>{analytics?.summary.meanIntensity?.toFixed(1) ?? "—"}</Text><Text style={styles.metricLabel}>intensidade média</Text></View>
        <View style={styles.metric}><Text style={styles.metricValue}>{items.length}</Text><Text style={styles.metricLabel}>itens para sessão</Text></View>
      </View>

      {analytics && (!analytics.window.historyComplete || !analytics.window.periodComplete) ? <View style={styles.info}><Ionicons name="information-circle-outline" size={18} color={colors.textMuted} /><Text style={styles.infoText}>O período possui histórico parcial ou dias em andamento. Considere apenas os registros disponíveis.</Text></View> : null}

      <Text style={styles.sectionTitle}>Registros recentes</Text>
      {records.length === 0 ? <Empty title="Nenhum registro disponível" description="Os registros autorizados aparecerão aqui." /> : (
        <View style={styles.timeline}>
          {records.slice(0, sessionMode ? 4 : 3).map((record) => (
            <View key={record.id} style={styles.timelineRow}>
              <View style={styles.timelineDot} />
              <View style={styles.timelineCopy}><Text style={styles.timelineTitle}>{emotionById.get(record.emotionId) ?? "Emoção"} · {record.intensity}/5</Text><Text style={styles.timelineMeta}>{dateTime(record.occurredAt)}</Text>{record.context ? <Text numberOfLines={2} style={styles.timelineContext}>{record.context}</Text> : null}</View>
            </View>
          ))}
          <Pressable onPress={() => router.push({ pathname: "/patients/[id]/history", params: { id } })} style={styles.inlineAction}><Text style={styles.inlineActionText}>Ver histórico completo</Text><Ionicons name="arrow-forward" size={16} color={colors.primary} /></Pressable>
        </View>
      )}

      <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Para falar na sessão</Text><Text style={styles.count}>{items.length}</Text></View>
      {items.length === 0 ? <Empty title="Nenhum item compartilhado" description="Textos e áudios adicionados pelo paciente aparecerão aqui enquanto o vínculo estiver ativo." /> : (
        <Pressable onPress={() => router.push({ pathname: "/patients/[id]/session-items", params: { id } })} style={({ pressed }) => [styles.focusCard, pressed && styles.pressed]}>
          <View style={styles.focusIcon}><Ionicons name={items[0]?.type === "AUDIO" ? "mic-outline" : "document-text-outline"} size={20} color={colors.primary} /></View>
          <View style={styles.focusCopy}><Text style={styles.focusTitle}>{items.length === 1 ? "1 item compartilhado" : `${items.length} itens compartilhados`}</Text><Text style={styles.focusMeta}>Texto ou áudio para retomar durante o atendimento</Text></View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
        </Pressable>
      )}

      <Text style={styles.sectionTitle}>Ferramentas</Text>
      <Pressable onPress={() => router.push({ pathname: "/patients/[id]/tools", params: { id } })} style={({ pressed }) => [styles.focusCard, pressed && styles.pressed]}>
        <View style={styles.focusIcon}><Ionicons name="sparkles-outline" size={20} color={colors.primary} /></View>
        <View style={styles.focusCopy}><Text style={styles.focusTitle}>{activeAssignments} indicação(ões) ativa(s)</Text><Text style={styles.focusMeta}>{inProgress} atividade(s) em andamento</Text></View>
        <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
      </Pressable>

      <View style={styles.quickActions}>
        <Pressable onPress={() => router.push({ pathname: "/patients/[id]/analytics", params: { id } })} style={({ pressed }) => [styles.quickAction, pressed && styles.pressed]}><Ionicons name="stats-chart-outline" size={19} color={colors.primary} /><Text style={styles.quickActionText}>Indicadores</Text></Pressable>
        <Pressable onPress={() => router.push({ pathname: "/patients/[id]/history", params: { id } })} style={({ pressed }) => [styles.quickAction, pressed && styles.pressed]}><Ionicons name="time-outline" size={19} color={colors.primary} /><Text style={styles.quickActionText}>Histórico</Text></Pressable>
      </View>

      {!sessionMode ? (
        <View style={styles.relationship}>
          <View style={styles.relationshipTitle}><Ionicons name="link-outline" size={18} color={colors.textMuted} /><Text style={styles.relationshipHeading}>Vínculo</Text></View>
          <Text style={styles.relationshipText}>Encerrar o vínculo remove seu acesso futuro aos dados deste paciente.</Text>
          <Pressable disabled={busy} onPress={endRelationship} style={({ pressed }) => [styles.dangerLink, pressed && styles.pressed, busy && styles.disabled]}><Text style={styles.dangerText}>{busy ? "Encerrando…" : "Encerrar vínculo"}</Text></Pressable>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 2, minHeight: 34 },
  backText: { color: colors.primary, fontSize: 13, fontWeight: "700" },
  patientHeader: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  avatar: { width: 54, height: 54, borderRadius: 27, backgroundColor: colors.primaryFaint, alignItems: "center", justifyContent: "center", marginTop: 2 },
  avatarText: { color: colors.primary, fontWeight: "800", fontSize: 19 },
  patientCopy: { flex: 1, gap: 3 },
  eyebrow: { color: colors.primary, fontSize: 10, lineHeight: 14, fontWeight: "800", letterSpacing: 1.5 },
  sessionCta: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.primaryFaint },
  sessionCtaIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  sessionCtaCopy: { flex: 1, gap: 2 },
  sessionCtaTitle: { color: colors.text, fontSize: 14, fontWeight: "800" },
  sessionCtaMeta: { color: colors.textMuted, fontSize: 11, lineHeight: 16 },
  metrics: { flexDirection: "row", gap: spacing.sm },
  metric: { flex: 1, minHeight: 86, padding: spacing.sm, justifyContent: "center", borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  metricValue: { color: colors.text, fontSize: 22, fontWeight: "800" },
  metricLabel: { color: colors.textMuted, fontSize: 10, lineHeight: 14 },
  info: { flexDirection: "row", gap: spacing.sm, padding: spacing.sm, borderRadius: radius.sm, backgroundColor: colors.surfaceMuted },
  infoText: { flex: 1, color: colors.textMuted, fontSize: 11, lineHeight: 16 },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: "700" },
  count: { minWidth: 26, height: 26, borderRadius: 13, textAlign: "center", textAlignVertical: "center", backgroundColor: colors.primaryFaint, color: colors.primary, fontSize: 12, fontWeight: "800" },
  timeline: { paddingLeft: 4 },
  timelineRow: { flexDirection: "row", gap: spacing.sm, paddingBottom: spacing.md },
  timelineDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.primarySoft, borderWidth: 2, borderColor: colors.primary, marginTop: 5 },
  timelineCopy: { flex: 1, gap: 2, paddingBottom: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  timelineTitle: { color: colors.text, fontSize: 14, fontWeight: "700" },
  timelineMeta: { color: colors.textSubtle, fontSize: 11 },
  timelineContext: { color: colors.textMuted, fontSize: 12, lineHeight: 17, marginTop: 2 },
  inlineAction: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", paddingVertical: 4 },
  inlineActionText: { color: colors.primary, fontSize: 12, fontWeight: "700" },
  focusCard: { minHeight: 70, flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface },
  focusIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryFaint },
  focusCopy: { flex: 1, gap: 2 },
  focusTitle: { color: colors.text, fontSize: 14, fontWeight: "700" },
  focusMeta: { color: colors.textMuted, fontSize: 11, lineHeight: 16 },
  quickActions: { flexDirection: "row", gap: spacing.sm },
  quickAction: { flex: 1, minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.surface },
  quickActionText: { color: colors.primary, fontSize: 12, fontWeight: "700" },
  relationship: { gap: spacing.xs, paddingTop: spacing.sm, marginTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
  relationshipTitle: { flexDirection: "row", alignItems: "center", gap: 6 },
  relationshipHeading: { color: colors.text, fontSize: 13, fontWeight: "700" },
  relationshipText: { color: colors.textMuted, fontSize: 11, lineHeight: 16 },
  dangerLink: { alignSelf: "flex-start", paddingVertical: 6 },
  dangerText: { color: colors.danger, fontSize: 12, fontWeight: "700" },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
});
