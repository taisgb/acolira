import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { analyticsRange } from "@/lib/psychologist";
import type { Analytics, Entitlements } from "@/lib/types";
import { Empty, ErrorText, Loading, Screen, Subtitle, Title } from "@/components/ui";
import { colors, radius, spacing } from "@/theme/tokens";

type Days = 7 | 30 | 90;
export default function PatientAnalytics() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [days, setDays] = useState<Days>(30);
  const [advanced, setAdvanced] = useState(false);
  const [data, setData] = useState<Analytics | null>(null);
  const [entitlements, setEntitlements] = useState<Entitlements>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true); setError("");
    try {
      const range = analyticsRange(days);
      const [rows, ents] = await Promise.all([
        api<Analytics>(`/psychologist/patients/${id}/analytics/${advanced ? "advanced" : "summary"}?from=${range.from}&to=${range.to}`),
        api<Entitlements>("/subscriptions/me/entitlements"),
      ]);
      setData(rows); setEntitlements(ents);
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar os indicadores."); }
    finally { setLoading(false); }
  }, [id, days, advanced]);

  useEffect(() => { void load(); }, [load]);

  return (
    <Screen>
      <Pressable onPress={() => router.back()} style={styles.back}><Ionicons name="chevron-back" size={18} color={colors.primary} /><Text style={styles.backText}>Acompanhamento</Text></Pressable>
      <Title>Indicadores</Title>
      <Subtitle>Leitura descritiva dos registros autorizados. Não representa diagnóstico, risco ou avaliação clínica automatizada.</Subtitle>

      <View style={styles.segment}>{([7, 30, 90] as const).map((value) => <Pressable key={value} onPress={() => setDays(value)} style={[styles.segmentItem, days === value && styles.segmentActive]}><Text style={[styles.segmentText, days === value && styles.segmentTextActive]}>{value} dias</Text></Pressable>)}</View>

      {entitlements.ADVANCED_ANALYTICS === true ? (
        <Pressable onPress={() => setAdvanced((value) => !value)} style={({ pressed }) => [styles.advancedToggle, pressed && styles.pressed]}>
          <View style={styles.advancedIcon}><Ionicons name="options-outline" size={18} color={colors.primary} /></View>
          <View style={styles.advancedCopy}><Text style={styles.advancedTitle}>{advanced ? "Indicadores avançados" : "Indicadores básicos"}</Text><Text style={styles.advancedMeta}>{advanced ? "Toque para voltar à visão essencial" : "Seu plano permite ampliar esta análise"}</Text></View>
          <Ionicons name="swap-horizontal-outline" size={18} color={colors.primary} />
        </Pressable>
      ) : null}

      {loading ? <Loading /> : null}
      {error ? <ErrorText message={error} /> : null}

      {!loading && data ? (
        <>
          {(!data.window.historyComplete || !data.window.periodComplete) ? <View style={styles.info}><Ionicons name="information-circle-outline" size={18} color={colors.textMuted} /><Text style={styles.infoText}>Este período contém histórico parcial ou dias em andamento. Interprete somente os registros disponíveis.</Text></View> : null}

          <View style={styles.metrics}>
            <View style={styles.metric}><Text style={styles.metricValue}>{data.summary.recordCount}</Text><Text style={styles.metricLabel}>registros</Text></View>
            <View style={styles.metric}><Text style={styles.metricValue}>{data.summary.daysWithRecords}</Text><Text style={styles.metricLabel}>dias com registros</Text></View>
            <View style={styles.metric}><Text style={styles.metricValue}>{data.summary.meanIntensity?.toFixed(1) ?? "—"}</Text><Text style={styles.metricLabel}>intensidade média</Text></View>
          </View>

          <View style={styles.card}>
            <View style={styles.cardHeading}><Ionicons name="stats-chart-outline" size={19} color={colors.primary} /><Text style={styles.cardTitle}>Distribuição das emoções</Text></View>
            {data.summary.dataStatus === "INSUFFICIENT_DATA" ? <Empty title="Dados insuficientes" description="Ainda não há registros suficientes neste período." /> : data.summary.frequencies.map((row) => (
              <View key={row.emotionId} style={styles.frequency}>
                <View style={styles.frequencyRow}><Text style={styles.frequencyName}>{row.name ?? "Emoção"}</Text><Text style={styles.frequencyValue}>{row.count} · {row.percentage.toFixed(1)}%</Text></View>
                <View style={styles.bar}><View style={[styles.fill, { width: `${Math.max(0, Math.min(100, row.percentage))}%` }]} /></View>
              </View>
            ))}
          </View>

          {data.variability ? <View style={styles.card}><View style={styles.cardHeading}><Ionicons name="pulse-outline" size={19} color={colors.primary} /><Text style={styles.cardTitle}>Variabilidade da intensidade</Text></View><Text style={styles.big}>{data.variability.intensityStandardDeviation?.toFixed(2) ?? "—"}</Text><Text style={styles.cardMeta}>Desvio-padrão populacional, usado apenas de forma descritiva.</Text></View> : null}
          {data.comparison ? <View style={styles.card}><View style={styles.cardHeading}><Ionicons name="git-compare-outline" size={19} color={colors.primary} /><Text style={styles.cardTitle}>Comparação com período anterior</Text></View><Text style={styles.cardMeta}>{data.comparison.status === "COMPARABLE" ? `${data.comparison.recordCountDelta ?? 0} registros de diferença; média de intensidade ${data.comparison.meanIntensityDelta?.toFixed(2) ?? "—"}.` : "Comparação indisponível por dados insuficientes ou período incompleto."}</Text></View> : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 2, minHeight: 34 },
  backText: { color: colors.primary, fontSize: 13, fontWeight: "700" },
  segment: { flexDirection: "row", backgroundColor: colors.surfaceMuted, padding: 4, borderRadius: radius.pill, gap: 4 },
  segmentItem: { flex: 1, minHeight: 38, justifyContent: "center", alignItems: "center", borderRadius: radius.pill },
  segmentActive: { backgroundColor: colors.surface },
  segmentText: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  segmentTextActive: { color: colors.primary },
  advancedToggle: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.primaryFaint },
  advancedIcon: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  advancedCopy: { flex: 1, gap: 2 },
  advancedTitle: { color: colors.text, fontSize: 13, fontWeight: "700" },
  advancedMeta: { color: colors.textMuted, fontSize: 10, lineHeight: 14 },
  info: { flexDirection: "row", gap: spacing.sm, padding: spacing.sm, borderRadius: radius.sm, backgroundColor: colors.surfaceMuted },
  infoText: { flex: 1, color: colors.textMuted, fontSize: 11, lineHeight: 16 },
  metrics: { flexDirection: "row", gap: spacing.sm },
  metric: { flex: 1, minHeight: 82, justifyContent: "center", padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  metricValue: { color: colors.text, fontSize: 22, fontWeight: "800" },
  metricLabel: { color: colors.textMuted, fontSize: 10, lineHeight: 14 },
  card: { padding: spacing.md, gap: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  cardHeading: { flexDirection: "row", alignItems: "center", gap: 7 },
  cardTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  cardMeta: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  big: { color: colors.primary, fontSize: 30, fontWeight: "800" },
  frequency: { gap: 6 },
  frequencyRow: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
  frequencyName: { color: colors.text, fontSize: 12, fontWeight: "600" },
  frequencyValue: { color: colors.textMuted, fontSize: 11 },
  bar: { height: 7, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted, overflow: "hidden" },
  fill: { height: 7, backgroundColor: colors.primary, borderRadius: radius.pill },
  pressed: { opacity: 0.7 },
});
