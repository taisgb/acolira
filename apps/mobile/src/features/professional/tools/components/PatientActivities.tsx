import { useCallback, useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useRouter } from "expo-router";
import { ApiError, api } from "@/lib/api";
import { BILLING_ROUTE, PLAN_NOTICES } from "@/features/professional/model/plan-availability";
import { formatAnswer, fieldLabel } from "@/features/tools/model/tool-runtime";
import { assignmentStatus, dateTime, sessionStatus } from "@/features/professional/model/psychologist";
import type { ToolArtifact, ToolAssignment, ToolCatalogItem, ToolSessionSummary } from "@/lib/types";
import { useProfessionalVisualTheme } from "@/features/professional-space/model/use-professional-visual-theme";
import { Empty, ErrorText, Loading, TextButton } from "@/shared/ui";
import { colors, radius, spacing } from "@/theme/tokens";

type Tab = "assignments" | "sessions" | "artifacts";
const TAB_LABELS: Record<Tab, string> = { assignments: "Indicações", sessions: "Atividades", artifacts: "Materiais" };

export function PatientActivities({patientId}:{patientId:string}) {
  const id=patientId;
  const router = useRouter();
  const theme = useProfessionalVisualTheme();
  const [assignments, setAssignments] = useState<ToolAssignment[]>([]);
  const [sessions, setSessions] = useState<ToolSessionSummary[]>([]);
  const [artifacts, setArtifacts] = useState<ToolArtifact[]>([]);
  const [catalog, setCatalog] = useState<ToolCatalogItem[]>([]);
  const [tab, setTab] = useState<Tab>("assignments");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [planBlocked, setPlanBlocked] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true); setError(""); setPlanBlocked(false);
    try {
      const [a, s, r, c] = await Promise.all([
        api<ToolAssignment[]>(`/psychologist/patients/${id}/tool-assignments?limit=100&offset=0`),
        api<ToolSessionSummary[]>(`/psychologist/patients/${id}/tool-sessions?limit=100&offset=0`),
        api<ToolArtifact[]>(`/psychologist/patients/${id}/tool-artifacts?limit=100&offset=0`),
        api<ToolCatalogItem[]>("/therapeutic-tools").catch(() => []),
      ]);
      setAssignments(a); setSessions(s); setArtifacts(r); setCatalog(c);
    } catch (e) {
      // 403 FEATURE_NOT_AVAILABLE = recurso fora do plano (restrição real no backend); demais falhas seguem como erro.
      if (e instanceof ApiError && e.code === "FEATURE_NOT_AVAILABLE") setPlanBlocked(true);
      else setError(e instanceof Error ? e.message : "Não foi possível carregar as ferramentas.");
    }
    finally { setLoading(false); }
  }, [id]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));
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

  // Sem tema confirmado não há cor a exibir (evita flash institucional em espaços personalizados).
  if (!theme.ready) return <View style={{ minHeight: 160 }} />;
  if (loading) return <Loading color={theme.ready ? theme.strong : undefined} />;

  if (planBlocked) return <View style={{ gap: spacing.sm }}>
    <Empty title="Atividades indisponíveis no seu plano" description={PLAN_NOTICES.assignActivity} />
    <TextButton accentColor={theme.strong} onPress={() => router.push(BILLING_ROUTE as never)}>Ver planos</TextButton>
  </View>;

  const counts = {
    assignments: assignments.filter((item) => item.status === "ACTIVE").length,
    sessions: sessions.filter((item) => item.status === "IN_PROGRESS").length,
    artifacts: artifacts.filter((item) => item.status === "ACTIVE").length,
  };

  return (
    <View style={{gap:spacing.md}}>

      <View style={styles.metrics}>
        <View style={[styles.metric, { backgroundColor: theme.faint }]}><Text style={styles.metricValue}>{counts.assignments}</Text><Text style={styles.metricLabel}>indicações ativas</Text></View>
        <View style={[styles.metric, { backgroundColor: theme.faint }]}><Text style={styles.metricValue}>{counts.sessions}</Text><Text style={styles.metricLabel}>em andamento</Text></View>
        <View style={[styles.metric, { backgroundColor: theme.faint }]}><Text style={styles.metricValue}>{counts.artifacts}</Text><Text style={styles.metricLabel}>materiais ativos</Text></View>
      </View>

      <View accessibilityRole="tablist" style={styles.tabs}>
        {(["assignments", "sessions", "artifacts"] as const).map((value) => (
          <Pressable key={value} accessibilityRole="tab" accessibilityLabel={TAB_LABELS[value]} accessibilityState={{ selected: tab === value }} hitSlop={{ top: 3, bottom: 3 }} onPress={() => setTab(value)} style={[styles.tab, tab === value && styles.tabActive]}>
            <Text style={[styles.tabText, tab === value && { color: theme.strong }]}>{TAB_LABELS[value]}</Text>
          </Pressable>
        ))}
      </View>

      {error ? <ErrorText message={error} /> : null}

      {tab === "assignments" ? (
        assignments.length === 0 ? <Empty title="Nenhuma indicação" description="Ainda não há indicações para este paciente." /> : (
          <View style={styles.list}>{assignments.map((item) => (
            <View key={item.id} style={styles.card}>
              <View style={styles.cardHeader}><View style={[styles.cardIcon, { backgroundColor: theme.faint }]}><Ionicons name="sparkles-outline" size={18} color={theme.strong} /></View><View style={styles.cardCopy}><Text style={styles.cardTitle}>{item.toolName || toolByVersion.get(item.toolVersionId) || "Ferramenta terapêutica"}</Text><Text style={styles.cardMeta}>{assignmentStatus(item.status)}</Text></View></View>
              {item.customInstruction ? <Text style={styles.body}>{item.customInstruction}</Text> : null}
              <Text style={styles.date}>Disponível desde {dateTime(item.availableFrom)}{item.availableUntil ? ` · até ${dateTime(item.availableUntil)}` : ""}</Text>
              {item.status === "ACTIVE" ? <Pressable accessibilityRole="button" accessibilityLabel={`Cancelar indicação: ${item.toolName || toolByVersion.get(item.toolVersionId) || "ferramenta terapêutica"}`} accessibilityState={{ disabled: busy === item.id, busy: busy === item.id }} hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }} disabled={busy === item.id} onPress={() => cancelAssignment(item)} style={({ pressed }) => [styles.cancel, pressed && styles.pressed, busy === item.id && styles.disabled]}><Text style={styles.cancelText}>{busy === item.id ? "Cancelando…" : "Cancelar indicação"}</Text></Pressable> : null}
            </View>
          ))}</View>
        )
      ) : null}

      {tab === "sessions" ? (
        sessions.length === 0 ? <Empty title="Nenhuma atividade iniciada" description="Quando o paciente iniciar uma atividade indicada, ela aparecerá aqui." /> : (
          <View style={styles.list}>{sessions.map((item) => (
            <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Abrir atividade ${item.toolName || toolByVersion.get(item.toolVersionId) || "terapêutica"}, ${sessionStatus(item.status)}`} onPress={() => router.push({ pathname: "/patients/[id]/tool-session", params: { id, sessionId: item.id } })} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
              <View style={styles.cardHeader}><View style={[styles.cardIcon, { backgroundColor: theme.faint }]}><Ionicons name="play-circle-outline" size={19} color={theme.strong} /></View><View style={styles.cardCopy}><Text style={styles.cardTitle}>{item.toolName || toolByVersion.get(item.toolVersionId) || "Atividade"}</Text><Text style={styles.cardMeta}>{sessionStatus(item.status)} · iniciada em {dateTime(item.startedAt)}</Text></View><Ionicons name="chevron-forward" size={18} color={colors.textSubtle} /></View>
            </Pressable>
          ))}</View>
        )
      ) : null}

      {tab === "artifacts" ? (
        artifacts.length === 0 ? <Empty title="Nenhum material salvo" description="Materiais gerados pelas ferramentas aparecerão aqui quando disponíveis." /> : (
          <View style={styles.list}>{artifacts.map((item) => (
            <View key={item.id} style={styles.card}>
              <View style={styles.cardHeader}><View style={[styles.cardIcon, { backgroundColor: theme.faint }]}><Ionicons name="documents-outline" size={18} color={theme.strong} /></View><View style={styles.cardCopy}><Text style={styles.cardTitle}>{item.session.definition.name}</Text><Text style={styles.cardMeta}>{item.status === "ACTIVE" ? "Ativo" : "Arquivado"} · versão {item.version}</Text></View></View>
              {item.session.artifactContent ? <View style={{gap:spacing.sm}}>{Object.entries(item.session.artifactContent).map(([key,value]) => <View key={key}><Text style={styles.cardMeta}>{fieldLabel(key)}</Text><Text style={styles.body}>{formatAnswer(item.session.definition.steps.find(s => s.key === key)?.config.answer || null, value, { ...item.session.configuration, ...item.session.artifactContent })}</Text></View>)}</View> : null}
            </View>
          ))}</View>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  metrics: { flexDirection: "row", gap: spacing.sm },
  metric: { flex: 1, minHeight: 78, justifyContent: "center", padding: spacing.sm, borderRadius: radius.md },
  metricValue: { color: colors.text, fontSize: 21, fontWeight: "800" },
  metricLabel: { color: colors.textMuted, fontSize: 10, lineHeight: 14 },
  tabs: { flexDirection: "row", backgroundColor: colors.surfaceMuted, borderRadius: radius.pill, padding: 4, gap: 4 },
  tab: { flex: 1, minHeight: 38, justifyContent: "center", alignItems: "center", borderRadius: radius.pill },
  tabActive: { backgroundColor: colors.surface },
  tabText: { color: colors.textMuted, fontSize: 11, fontWeight: "700" },
  list: { gap: spacing.sm },
  card: { padding: spacing.md, gap: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  cardIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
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
