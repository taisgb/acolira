import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { CareGoals } from "@/features/goals/components/CareGoals";
import { formatAnswer, fieldLabel } from "@/features/tools/model/tool-runtime";
import { assignmentStatus, dateTime, sessionStatus } from "@/features/professional/model/psychologist";
import type { ToolArtifact, ToolAssignment, ToolCatalogItem, ToolSessionSummary } from "@/lib/types";
import { Empty, ErrorText, Loading, Screen, Subtitle, Title } from "@/shared/ui";
import { colors, radius, spacing } from "@/theme/tokens";

type Tab = "assignments" | "sessions" | "artifacts";

export default function PatientTools() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [assignments, setAssignments] = useState<ToolAssignment[]>([]);
  const [sessions, setSessions] = useState<ToolSessionSummary[]>([]);
  const [artifacts, setArtifacts] = useState<ToolArtifact[]>([]);
  const [catalog, setCatalog] = useState<ToolCatalogItem[]>([]);
  const [tab, setTab] = useState<Tab>("assignments");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true); setError("");
    try {
      const [a, s, r, c] = await Promise.all([
        api<ToolAssignment[]>(`/psychologist/patients/${id}/tool-assignments?limit=100&offset=0`),
        api<ToolSessionSummary[]>(`/psychologist/patients/${id}/tool-sessions?limit=100&offset=0`),
        api<ToolArtifact[]>(`/psychologist/patients/${id}/tool-artifacts?limit=100&offset=0`),
        api<ToolCatalogItem[]>("/therapeutic-tools").catch(() => []),
      ]);
      setAssignments(a); setSessions(s); setArtifacts(r); setCatalog(c);
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar as ferramentas."); }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => { void load(); }, [load]);
  const toolByVersion = useMemo(() => new Map(catalog.map((tool) => [tool.toolVersionId, tool.definition.name])), [catalog]);

  function cancelAssignment(item: ToolAssignment) {
    Alert.alert("Cancelar indicação?", "A atividade deixa de ficar disponível para novas execuções. Sessões já existentes permanecem no histórico.", [
      { text: "Voltar", style: "cancel" },
      { text: "Cancelar indicação", style: "destructive", onPress: () => void cancelNow(item.id) },
    ]);
  }

  async function cancelNow(assignmentId: string) {
    setBusy(assignmentId); setError("");
    try { await api(`/tool-assignments/${assignmentId}`, { method: "PATCH", body: JSON.stringify({ status: "CANCELLED" }) }); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível cancelar a indicação."); }
    finally { setBusy(""); }
  }

  if (loading) return <Loading />;

  const counts = {
    assignments: assignments.filter((item) => item.status === "ACTIVE").length,
    sessions: sessions.filter((item) => item.status === "IN_PROGRESS").length,
    artifacts: artifacts.filter((item) => item.status === "ACTIVE").length,
  };

  return (
    <Screen>
      <Pressable onPress={() => router.back()} style={styles.back}><Ionicons name="chevron-back" size={18} color={colors.primary} /><Text style={styles.backText}>Acompanhamento</Text></Pressable>
      <Title>Ferramentas e metas</Title>
      <Subtitle>Proponha metas e acompanhe as atividades deste paciente.</Subtitle>
      {id ? <CareGoals patientId={id} /> : null}

      <View style={styles.metrics}>
        <View style={styles.metric}><Text style={styles.metricValue}>{counts.assignments}</Text><Text style={styles.metricLabel}>indicações ativas</Text></View>
        <View style={styles.metric}><Text style={styles.metricValue}>{counts.sessions}</Text><Text style={styles.metricLabel}>em andamento</Text></View>
        <View style={styles.metric}><Text style={styles.metricValue}>{counts.artifacts}</Text><Text style={styles.metricLabel}>materiais ativos</Text></View>
      </View>

      <View style={styles.tabs}>
        {(["assignments", "sessions", "artifacts"] as const).map((value) => (
          <Pressable key={value} onPress={() => setTab(value)} style={[styles.tab, tab === value && styles.tabActive]}>
            <Text style={[styles.tabText, tab === value && styles.tabTextActive]}>{value === "assignments" ? "Indicações" : value === "sessions" ? "Atividades" : "Materiais"}</Text>
          </Pressable>
        ))}
      </View>

      {error ? <ErrorText message={error} /> : null}

      {tab === "assignments" ? (
        assignments.length === 0 ? <Empty title="Nenhuma indicação" description="Ainda não há indicações para este paciente." /> : (
          <View style={styles.list}>{assignments.map((item) => (
            <View key={item.id} style={styles.card}>
              <View style={styles.cardHeader}><View style={styles.cardIcon}><Ionicons name="sparkles-outline" size={18} color={colors.primary} /></View><View style={styles.cardCopy}><Text style={styles.cardTitle}>{item.toolName || toolByVersion.get(item.toolVersionId) || "Ferramenta terapêutica"}</Text><Text style={styles.cardMeta}>{assignmentStatus(item.status)}</Text></View></View>
              {item.customInstruction ? <Text style={styles.body}>{item.customInstruction}</Text> : null}
              <Text style={styles.date}>Disponível desde {dateTime(item.availableFrom)}{item.availableUntil ? ` · até ${dateTime(item.availableUntil)}` : ""}</Text>
              {item.status === "ACTIVE" ? <Pressable disabled={busy === item.id} onPress={() => cancelAssignment(item)} style={({ pressed }) => [styles.cancel, pressed && styles.pressed, busy === item.id && styles.disabled]}><Text style={styles.cancelText}>{busy === item.id ? "Cancelando…" : "Cancelar indicação"}</Text></Pressable> : null}
            </View>
          ))}</View>
        )
      ) : null}

      {tab === "sessions" ? (
        sessions.length === 0 ? <Empty title="Nenhuma atividade iniciada" description="Quando o paciente iniciar uma atividade indicada, ela aparecerá aqui." /> : (
          <View style={styles.list}>{sessions.map((item) => (
            <Pressable key={item.id} onPress={() => router.push({ pathname: "/patients/[id]/tool-session", params: { id, sessionId: item.id } })} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
              <View style={styles.cardHeader}><View style={styles.cardIcon}><Ionicons name="play-circle-outline" size={19} color={colors.primary} /></View><View style={styles.cardCopy}><Text style={styles.cardTitle}>{item.toolName || toolByVersion.get(item.toolVersionId) || "Atividade"}</Text><Text style={styles.cardMeta}>{sessionStatus(item.status)} · iniciada em {dateTime(item.startedAt)}</Text></View><Ionicons name="chevron-forward" size={18} color={colors.textSubtle} /></View>
            </Pressable>
          ))}</View>
        )
      ) : null}

      {tab === "artifacts" ? (
        artifacts.length === 0 ? <Empty title="Nenhum material salvo" description="Materiais gerados pelas ferramentas aparecerão aqui quando disponíveis." /> : (
          <View style={styles.list}>{artifacts.map((item) => (
            <View key={item.id} style={styles.card}>
              <View style={styles.cardHeader}><View style={styles.cardIcon}><Ionicons name="documents-outline" size={18} color={colors.primary} /></View><View style={styles.cardCopy}><Text style={styles.cardTitle}>{item.session.definition.name}</Text><Text style={styles.cardMeta}>{item.status === "ACTIVE" ? "Ativo" : "Arquivado"} · versão {item.version}</Text></View></View>
              {item.session.artifactContent ? <View style={{gap:spacing.sm}}>{Object.entries(item.session.artifactContent).map(([key,value]) => <View key={key}><Text style={styles.cardMeta}>{fieldLabel(key)}</Text><Text style={styles.body}>{formatAnswer(item.session.definition.steps.find(s => s.key === key)?.config.answer || null, value, { ...item.session.configuration, ...item.session.artifactContent })}</Text></View>)}</View> : null}
            </View>
          ))}</View>
        )
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 2, minHeight: 34 },
  backText: { color: colors.primary, fontSize: 13, fontWeight: "700" },
  metrics: { flexDirection: "row", gap: spacing.sm },
  metric: { flex: 1, minHeight: 78, justifyContent: "center", padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.primaryFaint },
  metricValue: { color: colors.text, fontSize: 21, fontWeight: "800" },
  metricLabel: { color: colors.textMuted, fontSize: 10, lineHeight: 14 },
  tabs: { flexDirection: "row", backgroundColor: colors.surfaceMuted, borderRadius: radius.pill, padding: 4, gap: 4 },
  tab: { flex: 1, minHeight: 38, justifyContent: "center", alignItems: "center", borderRadius: radius.pill },
  tabActive: { backgroundColor: colors.surface },
  tabText: { color: colors.textMuted, fontSize: 11, fontWeight: "700" },
  tabTextActive: { color: colors.primary },
  list: { gap: spacing.sm },
  card: { padding: spacing.md, gap: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  cardIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryFaint },
  cardCopy: { flex: 1, gap: 2 },
  cardTitle: { color: colors.text, fontSize: 14, fontWeight: "700" },
  cardMeta: { color: colors.textMuted, fontSize: 11, lineHeight: 16 },
  body: { color: colors.text, fontSize: 13, lineHeight: 19 },
  date: { color: colors.textSubtle, fontSize: 10, lineHeight: 14 },
  cancel: { alignSelf: "flex-start", paddingVertical: 4 },
  cancelText: { color: colors.danger, fontSize: 12, fontWeight: "700" },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
});
