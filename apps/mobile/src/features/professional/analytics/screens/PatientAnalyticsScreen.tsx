import { exportReport } from "@/lib/report-export";
import { AnalyticsDetails } from "@/features/professional/analytics/components/AnalyticsDetails";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { analyticsRange } from "@/features/professional/model/psychologist";
import type { Analytics, Entitlements } from "@/lib/types";
import { Empty, ErrorText, Screen, Skeleton, Subtitle, TextButton, Title } from "@/shared/ui";
import { colors, radius, spacing } from "@/theme/tokens";

type Days = 7 | 30 | 90;

function signed(value: number | null, digits = 0) {
  if (value == null) return "—";
  const formatted = value.toFixed(digits);
  return value > 0 ? `+${formatted}` : formatted;
}

function comparisonCopy(comparison: Analytics["comparison"]) {
  if (!comparison || comparison.status !== "COMPARABLE") {
    return "Ainda não há dois períodos completos com dados suficientes para comparação.";
  }
  const recordPart = comparison.recordCountDelta == null
    ? "quantidade de registros indisponível"
    : `${signed(comparison.recordCountDelta)} registro(s)`;
  const intensityPart = comparison.meanIntensityDelta == null
    ? "intensidade média indisponível"
    : `${signed(comparison.meanIntensityDelta, 1)} na intensidade média`;
  return `${recordPart} e ${intensityPart} em relação ao período anterior.`;
}

function AnalyticsSkeleton() {
  return (
    <View style={styles.skeletonWrap}>
      <View style={styles.metrics}>
        {[1, 2, 3].map((key) => <Skeleton key={key} height={86} style={styles.skeletonMetric} />)}
      </View>
      <Skeleton height={104} />
      <Skeleton height={210} />
      <Skeleton height={112} />
    </View>
  );
}

export default function PatientAnalytics() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const loadGeneration=useRef(0);
  const [days, setDays] = useState<Days>(30);
  const [advanced, setAdvanced] = useState(false);
  const [data, setData] = useState<Analytics | null>(null);
  const [entitlements, setEntitlements] = useState<Entitlements>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting,setExporting]=useState(false);

  const load = useCallback(async () => {
    const generation=++loadGeneration.current;
    if (!id) return;
    setLoading(true);
    setData(null);
    setError("");
    try {
      const range = analyticsRange(days);
      const [rows, ents] = await Promise.all([
        api<Analytics>(`/psychologist/patients/${id}/analytics/${advanced ? "advanced" : "summary"}?from=${range.from}&to=${range.to}`),
        api<Entitlements>("/subscriptions/me/entitlements"),
      ]);
      if(generation!==loadGeneration.current)return;
      setData(rows);
      setEntitlements(ents);
    } catch (e) {
      if(generation!==loadGeneration.current)return;
      setError(e instanceof Error ? e.message : "Não foi possível carregar os indicadores.");
    } finally {
      if(generation===loadGeneration.current)setLoading(false);
    }
  }, [id, days, advanced]);

  useEffect(() => { void load(); return ()=>{loadGeneration.current++;}; }, [load]);

  async function pdf(mode:"FULL"|"SESSION") {
    if(exporting)return;
    setExporting(true);setError("");
    try {const range=analyticsRange(days);await exportReport(`/psychologist/patients/${id}/reports.pdf?from=${range.from}&to=${range.to}&mode=${mode}`);}
    catch(e){setError(e instanceof Error?e.message:"Não foi possível exportar o PDF.");}finally{setExporting(false);}
  }
  const topEmotion = [...(data?.summary.frequencies??[])].sort((a,b)=>b.count-a.count||a.emotionId.localeCompare(b.emotionId))[0]??null;
  const coverage = useMemo(() => {
    if (!data || data.window.days <= 0) return 0;
    return data.quality.coveragePercentage??0;
  }, [data]);
  const lastRecorded = data?.summary.lastRecordedAt
    ? new Date(data.summary.lastRecordedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
    : "Nenhum registro no período";

  return (
    <Screen>
      <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}>
        <Ionicons name="chevron-back" size={18} color={colors.primary} />
        <Text style={styles.backText}>Acompanhamento</Text>
      </Pressable>
      <Title>Indicadores</Title>
      <Subtitle>Uma leitura descritiva dos registros autorizados para apoiar a conversa clínica.</Subtitle>

      <View style={styles.segment}>
        {([7, 30, 90] as const).map((value) => (
          <Pressable
            accessibilityRole="button"
            key={value}
            onPress={() => setDays(value)}
            style={[styles.segmentItem, days === value && styles.segmentActive]}
          >
            <Text style={[styles.segmentText, days === value && styles.segmentTextActive]}>{value} dias</Text>
          </Pressable>
        ))}
      </View>

      {entitlements.ADVANCED_ANALYTICS === true && entitlements.ADVANCED_REPORTS === true ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setAdvanced((value) => !value)}
          style={({ pressed }) => [styles.advancedToggle, pressed && styles.pressed]}
        >
          <View style={styles.advancedIcon}><Ionicons name="options-outline" size={18} color={colors.primary} /></View>
          <View style={styles.advancedCopy}>
            <Text style={styles.advancedTitle}>{advanced ? "Visão avançada" : "Visão essencial"}</Text>
            <Text style={styles.advancedMeta}>{advanced ? "Variabilidade e comparação estão visíveis" : "Toque para ampliar os indicadores deste período"}</Text>
          </View>
          <Ionicons name={advanced ? "chevron-up" : "chevron-down"} size={18} color={colors.primary} />
        </Pressable>
      ) : null}

      {entitlements.PDF_REPORTS===true?<TextButton disabled={exporting} onPress={()=>void pdf("FULL")}>{exporting?"Gerando PDF…":"Exportar PDF"}</TextButton>:null}
      {entitlements.ADVANCED_REPORTS===true&&entitlements.PDF_REPORTS===true&&entitlements.ADVANCED_ANALYTICS===true?<TextButton disabled={exporting} onPress={()=>void pdf("SESSION")}>PDF para sessão</TextButton>:null}

      {error ? (
        <View style={styles.errorWrap}>
          <ErrorText message={error} />
          <TextButton onPress={() => void load()}>Tentar novamente</TextButton>
        </View>
      ) : null}

      {loading ? <AnalyticsSkeleton /> : null}

      {!loading && data ? (
        <>
          {(!data.window.historyComplete || !data.window.periodComplete) ? (
            <View style={styles.info}>
              <Ionicons name="information-circle-outline" size={18} color={colors.textMuted} />
              <Text style={styles.infoText}>O período contém histórico parcial ou dias em andamento. Considere apenas os registros disponíveis.</Text>
            </View>
          ) : null}

          <AnalyticsDetails key={`${id}-${days}-${advanced}`} data={data} patientId={id}/>
          <View style={styles.metrics}>
            <View style={styles.metric}>
              <Text style={styles.metricValue}>{data.summary.recordCount}</Text>
              <Text style={styles.metricLabel}>registros</Text>
            </View>
            <View style={styles.metric}>
              <Text style={styles.metricValue}>{data.summary.daysWithRecords}</Text>
              <Text style={styles.metricLabel}>dias registrados</Text>
            </View>
            <View style={styles.metric}>
              <Text style={styles.metricValue}>{data.summary.meanIntensity?.toFixed(1) ?? "—"}</Text>
              <Text style={styles.metricLabel}>intensidade média</Text>
            </View>
          </View>

          <View style={styles.rhythmCard}>
            <View style={styles.rhythmHeader}>
              <View>
                <Text style={styles.cardEyebrow}>RITMO DE REGISTRO</Text>
                <Text style={styles.cardTitle}>{data.quality.daysWithRecords} de {data.quality.completeAccessibleDays} dias completos com registro</Text>
              </View>
              <Text style={styles.rhythmPercent}>{Math.round(coverage)}%</Text>
            </View>
            <View style={styles.coverageTrack}>
              <View style={[styles.coverageFill, { width: `${coverage}%` }]} />
            </View>
            <View style={styles.lastRow}>
              <Ionicons name="time-outline" size={15} color={colors.textMuted} />
              <Text style={styles.lastText}>Último registro: {lastRecorded}</Text>
            </View>
          </View>

          {data.summary.dataStatus === "INSUFFICIENT_DATA" ? (
            <Empty title="Dados insuficientes" description="Ainda não há registros suficientes neste período para distribuir as emoções." />
          ) : (
            <View style={styles.card}>
              <View style={styles.cardHeading}>
                <View style={styles.cardIcon}><Ionicons name="pie-chart-outline" size={18} color={colors.primary} /></View>
                <View style={styles.cardHeadingCopy}>
                  <Text style={styles.cardTitle}>Emoções registradas</Text>
                  <Text style={styles.cardMeta}>{topEmotion ? `${topEmotion.name ?? "Emoção"} foi a mais registrada no período.` : "Distribuição dos registros no período."}</Text>
                </View>
              </View>
              {[...data.summary.frequencies].sort((a,b)=>b.count-a.count||a.emotionId.localeCompare(b.emotionId)).map((row, index) => (
                <View key={row.emotionId} style={styles.frequency}>
                  <View style={styles.frequencyRow}>
                    <View style={styles.frequencyLabelWrap}>
                      <Text style={styles.frequencyRank}>{String(index + 1).padStart(2, "0")}</Text>
                      <View>
                        <Text style={styles.frequencyName}>{row.name ?? "Emoção"}</Text>
                        <Text style={styles.frequencyMeta}>{row.count} registro(s){row.meanIntensity != null ? ` · média ${row.meanIntensity.toFixed(1)}/5` : ""}</Text>
                      </View>
                    </View>
                    <Text style={styles.frequencyValue}>{row.percentage.toFixed(0)}%</Text>
                  </View>
                  <View style={styles.bar}>
                    <View style={[styles.fill, { width: `${Math.max(0, Math.min(100, row.percentage))}%` }]} />
                  </View>
                </View>
              ))}
            </View>
          )}

          {advanced && data.variability ? (
            <View style={styles.card}>
              <View style={styles.cardHeading}>
                <View style={styles.cardIcon}><Ionicons name="pulse-outline" size={18} color={colors.primary} /></View>
                <View style={styles.cardHeadingCopy}>
                  <Text style={styles.cardTitle}>Variabilidade da intensidade</Text>
                  <Text style={styles.cardMeta}>Mostra o quanto as intensidades registradas variaram entre si.</Text>
                </View>
              </View>
              <View style={styles.singleMetricRow}>
                <Text style={styles.big}>{data.variability.intensityStandardDeviation?.toFixed(2) ?? "—"}</Text>
                <Text style={styles.singleMetricLabel}>desvio-padrão populacional</Text>
              </View>
            </View>
          ) : null}

          {advanced && data.comparison ? (
            <View style={styles.card}>
              <View style={styles.cardHeading}>
                <View style={styles.cardIcon}><Ionicons name="git-compare-outline" size={18} color={colors.primary} /></View>
                <View style={styles.cardHeadingCopy}>
                  <Text style={styles.cardTitle}>Período anterior</Text>
                  <Text style={styles.cardMeta}>{comparisonCopy(data.comparison)}</Text>
                </View>
              </View>
              {data.comparison.status === "COMPARABLE" ? (
                <View style={styles.comparisonGrid}>
                  <View style={styles.comparisonItem}>
                    <Ionicons name="documents-outline" size={18} color={colors.primary} />
                    <Text style={styles.comparisonValue}>{signed(data.comparison.recordCountDelta)}</Text>
                    <Text style={styles.comparisonLabel}>registros</Text>
                  </View>
                  <View style={styles.comparisonItem}>
                    <Ionicons name="speedometer-outline" size={18} color={colors.primary} />
                    <Text style={styles.comparisonValue}>{signed(data.comparison.meanIntensityDelta, 1)}</Text>
                    <Text style={styles.comparisonLabel}>intensidade média</Text>
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}

          <View style={styles.disclaimer}>
            <Ionicons name="shield-checkmark-outline" size={17} color={colors.textMuted} />
            <Text style={styles.disclaimerText}>Estes indicadores são descritivos. Não produzem diagnóstico, classificação de risco ou recomendação clínica automática.</Text>
          </View>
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
  errorWrap: { gap: 2 },
  skeletonWrap: { gap: spacing.md },
  skeletonMetric: { flex: 1 },
  metrics: { flexDirection: "row", gap: spacing.sm },
  metric: { flex: 1, minHeight: 86, justifyContent: "center", padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  metricValue: { color: colors.text, fontSize: 22, fontWeight: "800" },
  metricLabel: { color: colors.textMuted, fontSize: 10, lineHeight: 14 },
  rhythmCard: { padding: spacing.md, gap: spacing.sm, borderRadius: radius.md, backgroundColor: colors.primaryFaint },
  rhythmHeader: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm, alignItems: "flex-start" },
  rhythmPercent: { color: colors.primary, fontSize: 22, fontWeight: "800" },
  cardEyebrow: { color: colors.primary, fontSize: 9, lineHeight: 13, fontWeight: "800", letterSpacing: 1.3 },
  coverageTrack: { height: 8, borderRadius: radius.pill, overflow: "hidden", backgroundColor: colors.primarySoft },
  coverageFill: { height: 8, borderRadius: radius.pill, backgroundColor: colors.primary },
  lastRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  lastText: { flex: 1, color: colors.textMuted, fontSize: 11, lineHeight: 15 },
  card: { padding: spacing.md, gap: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  cardHeading: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  cardIcon: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryFaint },
  cardHeadingCopy: { flex: 1, gap: 2 },
  cardTitle: { color: colors.text, fontSize: 15, lineHeight: 20, fontWeight: "700" },
  cardMeta: { color: colors.textMuted, fontSize: 11, lineHeight: 16 },
  frequency: { gap: 7 },
  frequencyRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  frequencyLabelWrap: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flex: 1 },
  frequencyRank: { width: 22, color: colors.textSubtle, fontSize: 10, fontWeight: "800" },
  frequencyName: { color: colors.text, fontSize: 13, fontWeight: "700" },
  frequencyMeta: { color: colors.textMuted, fontSize: 10, marginTop: 1 },
  frequencyValue: { color: colors.primary, fontSize: 13, fontWeight: "800" },
  bar: { height: 7, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted, overflow: "hidden" },
  fill: { height: 7, backgroundColor: colors.primary, borderRadius: radius.pill },
  singleMetricRow: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm },
  big: { color: colors.primary, fontSize: 30, fontWeight: "800" },
  singleMetricLabel: { color: colors.textMuted, fontSize: 11 },
  comparisonGrid: { flexDirection: "row", gap: spacing.sm },
  comparisonItem: { flex: 1, minHeight: 86, padding: spacing.sm, gap: 2, borderRadius: radius.sm, backgroundColor: colors.surfaceMuted },
  comparisonValue: { color: colors.text, fontSize: 20, fontWeight: "800" },
  comparisonLabel: { color: colors.textMuted, fontSize: 10 },
  disclaimer: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, paddingTop: spacing.xs },
  disclaimerText: { flex: 1, color: colors.textSubtle, fontSize: 10, lineHeight: 15 },
  pressed: { opacity: 0.72 },
});
