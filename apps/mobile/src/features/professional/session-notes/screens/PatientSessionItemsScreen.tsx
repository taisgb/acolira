import { EmotionFace } from "@/features/emotions/components/EmotionFace";
import { emotionLook } from "@/features/emotions/model/emotion-presentation";
import { useProfessionalVisualTheme } from "@/features/professional-space/model/use-professional-visual-theme";
import { dateTime } from "@/features/professional/model/psychologist";
import { PatientSubscreenHeader, ThemePending } from "@/features/professional/patients/components/PatientSubscreen";
import { PeriodButton, PeriodSheet } from "@/features/professional/patients/components/PeriodSheet";
import { periodLabel, periodRange, periodStart, type CarePeriod } from "@/features/professional/patients/model/period";
import { api, apiAudioBytes } from "@/lib/api";
import type { Analytics, Entitlements, SessionItem } from "@/lib/types";
import { RemoteAudio } from "@/shared/media/RemoteAudio";
import { Empty, ErrorText, Screen, Skeleton, TextButton } from "@/shared/ui";
import { colors, radius, spacing } from "@/theme/tokens";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

const PAGE = 20;
type SharedItem = Pick<SessionItem, "id" | "type" | "content" | "durationSeconds" | "authoredAt" | "createdAt"> & { discussedAt: string | null };

function duration(seconds: number | null) {
  const total = Math.max(0, Math.ceil(seconds ?? 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** Preparar sessão: notas e áudios compartilhados + contexto descritivo do período. Sem IA. */
export default function PrepareSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useProfessionalVisualTheme();
  const [period, setPeriod] = useState<CarePeriod>(30);
  const [sheet, setSheet] = useState(false);
  const [items, setItems] = useState<SharedItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [context, setContext] = useState<Analytics | null>(null);
  const [contextError, setContextError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const generation = useRef(0);

  // Recarrega integralmente ao trocar de paciente ou período: nada é reaproveitado entre pacientes.
  useEffect(() => {
    if (!id) return;
    const current = ++generation.current;
    setLoading(true); setError(""); setItems([]); setHasMore(false); setContext(null); setContextError(false);
    const from = periodStart(period);
    const range = periodRange(period);
    const notes = api<SharedItem[]>(`/psychologist/patients/${id}/session-items?limit=${PAGE}&offset=0${from ? `&from=${encodeURIComponent(from)}` : ""}`);
    const summary = api<Entitlements>("/subscriptions/me/entitlements").catch(() => ({} as Entitlements))
      .then(ents => api<Analytics>(`/psychologist/patients/${id}/analytics/${ents.ADVANCED_ANALYTICS === true && ents.ADVANCED_REPORTS === true ? "advanced" : "summary"}?from=${range.from}&to=${range.to}`));
    void notes.then(rows => { if (current === generation.current) { setItems(rows); setHasMore(rows.length === PAGE); } })
      .catch(e => { if (current === generation.current) setError(e instanceof Error ? e.message : "Não foi possível carregar as notas compartilhadas."); })
      .finally(() => { if (current === generation.current) setLoading(false); });
    void summary.then(value => { if (current === generation.current) setContext(value); })
      .catch(() => { if (current === generation.current) setContextError(true); });
    return () => { generation.current++; };
  }, [id, period, refresh]);

  const loadMore = useCallback(async () => {
    if (!id || loadingMore || !hasMore) return;
    const current = generation.current;
    setLoadingMore(true);
    try {
      const from = periodStart(period);
      const rows = await api<SharedItem[]>(`/psychologist/patients/${id}/session-items?limit=${PAGE}&offset=${items.length}${from ? `&from=${encodeURIComponent(from)}` : ""}`);
      if (current !== generation.current) return;
      setItems(previous => [...previous, ...rows]); setHasMore(rows.length === PAGE);
    } catch (e) { if (current === generation.current) setError(e instanceof Error ? e.message : "Não foi possível carregar mais notas."); }
    finally { if (current === generation.current) setLoadingMore(false); }
  }, [id, period, items.length, hasMore, loadingMore]);

  if (!theme.ready) return <ThemePending/>;
  const accent = theme.strong, soft = theme.soft;
  const top = [...(context?.summary.frequencies ?? [])].sort((a, b) => b.count - a.count || a.emotionId.localeCompare(b.emotionId)).slice(0, 3);
  const questions = context?.preparation?.questions ?? [];

  return <Screen>
    <PatientSubscreenHeader title="Preparar sessão" accent={accent} backLabel="Voltar" onBack={() => router.back()}/>
    <PeriodButton value={period} accent={accent} onPress={() => setSheet(true)}/>

    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Contexto do período</Text>
      <Text style={styles.sectionMeta}>{periodLabel(period)} · registros emocionais autorizados</Text>
    </View>
    {!context && !contextError ? <Skeleton height={118}/> : null}
    {contextError ? <Empty title="Contexto indisponível" description="Não foi possível consultar os registros deste período. As notas compartilhadas continuam disponíveis abaixo."/> : null}
    {context ? <View style={[styles.contextCard, { backgroundColor: soft }]}>
      {context.summary.recordCount === 0 ? <Text style={styles.contextText}>Nenhum registro emocional autorizado neste período. A ausência de registros não indica, por si só, mudança no estado emocional.</Text> : <>
        <Text style={styles.contextText}>{context.summary.recordCount} {context.summary.recordCount === 1 ? "registro" : "registros"} em {context.summary.daysWithRecords} {context.summary.daysWithRecords === 1 ? "dia" : "dias"}{context.summary.meanIntensity != null ? ` · intensidade média ${context.summary.meanIntensity.toFixed(1).replace(".", ",")}/5` : ""}.</Text>
        {top.map(row => { const look = emotionLook(row.code ?? ""); return <View key={row.emotionId} style={styles.emotionRow}>
          <View style={[styles.emotionMark, { backgroundColor: look.background }]}><EmotionFace code={row.code ?? ""} size={18} color={look.foreground}/></View>
          <Text style={styles.emotionName}>{row.name ?? "Emoção"}</Text>
          <Text style={styles.emotionValue}>{row.count} · {row.percentage.toFixed(0)}%</Text>
        </View>; })}
      </>}
      {questions.length ? <View style={styles.questions}>
        <Text style={styles.questionsTitle}>Pontos para explorar</Text>
        {questions.map((q, i) => <Text key={`q${i}`} style={styles.contextText}>• {q}</Text>)}
        {(context.preparation?.limitations ?? []).map((l, i) => <Text key={`l${i}`} style={styles.fine}>{l}</Text>)}
      </View> : null}
      <Text style={styles.fine}>Dados descritivos. Frequência de registros não indica diagnóstico nem evolução clínica.</Text>
      <Pressable accessibilityRole="button" onPress={() => id && router.push({ pathname: "/patients/[id]/analytics", params: { id } })} style={styles.link}>
        <Text style={[styles.linkText, { color: accent }]}>Ver registros e evolução</Text><Ionicons name="chevron-forward" size={15} color={accent}/>
      </Pressable>
    </View> : null}

    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Compartilhados pelo paciente</Text>
      <Text style={styles.sectionMeta}>Em ordem cronológica, mais recentes primeiro</Text>
    </View>
    {error ? <View><ErrorText message={error}/><TextButton onPress={() => setRefresh(v => v + 1)}>Tentar novamente</TextButton></View> : null}
    {loading ? <View style={styles.list}><Skeleton height={96}/><Skeleton height={96}/></View> : null}
    {!loading && !error && items.length === 0 ? <Empty title="Nenhuma nota compartilhada" description={period === "ALL" ? "As notas e áudios que o paciente compartilhar para a sessão aparecerão aqui." : "Não há notas compartilhadas neste período. Experimente o período disponível."}/> : null}
    {items.length ? <View style={styles.list}>
      {items.map(item => <View key={item.id} style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={[styles.icon, { backgroundColor: soft }]}><Ionicons name={item.type === "AUDIO" ? "mic-outline" : "document-text-outline"} size={19} color={accent}/></View>
          <View style={styles.flex}>
            <Text style={styles.type}>{item.type === "AUDIO" ? "Áudio compartilhado" : "Nota compartilhada"}</Text>
            <Text style={styles.date}>{dateTime(item.authoredAt)}{item.type === "AUDIO" ? ` · ${duration(item.durationSeconds)}` : ""}</Text>
          </View>
          {item.discussedAt ? <View style={styles.badge}><Text style={styles.badgeText}>Conversado</Text></View> : null}
        </View>
        {item.content ? <Text style={styles.content}>{item.content}</Text> : null}
        {item.type === "AUDIO" && id ? <RemoteAudio getAudio={() => apiAudioBytes(`/psychologist/patients/${id}/session-items/${item.id}/audio`)}/> : null}
      </View>)}
    </View> : null}
    {hasMore ? <TextButton disabled={loadingMore} onPress={() => void loadMore()}>{loadingMore ? "Carregando…" : "Carregar mais"}</TextButton> : null}
    <Text style={styles.fine}>Somente conteúdo compartilhado pelo paciente sob o vínculo ativo e o consentimento de histórico. Nenhuma interpretação clínica é gerada automaticamente.</Text>

    <PeriodSheet visible={sheet} value={period} accent={accent} soft={soft} onSelect={setPeriod} onClose={() => setSheet(false)}/>
  </Screen>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: { gap: 2, paddingTop: spacing.xs },
  sectionTitle: { fontSize: 17, fontWeight: "700", color: colors.text },
  sectionMeta: { fontSize: 12, color: colors.textMuted },
  contextCard: { padding: spacing.md, gap: spacing.sm, borderRadius: radius.lg },
  contextText: { fontSize: 13, lineHeight: 19, color: colors.text },
  emotionRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  emotionMark: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  emotionName: { flex: 1, fontSize: 13, fontWeight: "600", color: colors.text },
  emotionValue: { fontSize: 12, color: colors.textMuted },
  questions: { gap: 4, paddingTop: spacing.xs },
  questionsTitle: { fontSize: 13, fontWeight: "700", color: colors.text },
  link: { flexDirection: "row", alignItems: "center", gap: 2, alignSelf: "flex-start", minHeight: 36 },
  linkText: { fontSize: 13, fontWeight: "700" },
  list: { gap: spacing.sm },
  card: { padding: spacing.md, gap: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  icon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  type: { color: colors.text, fontSize: 14, fontWeight: "700" },
  date: { color: colors.textSubtle, fontSize: 11, marginTop: 2 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted },
  badgeText: { fontSize: 10, fontWeight: "700", color: colors.textMuted },
  content: { color: colors.text, fontSize: 14, lineHeight: 21 },
  fine: { color: colors.textSubtle, fontSize: 11, lineHeight: 16 },
});
