import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { analyticsRange } from "@/lib/psychologist";
import type { Analytics, Entitlements } from "@/lib/types";
import { Card, Empty, ErrorText, Loading, Screen, Subtitle, Title, uiStyles } from "@/components/ui";
import { colors, radius, spacing } from "@/theme/tokens";

type Days = 7 | 30 | 90;
export default function PatientAnalytics() {
  const { id } = useLocalSearchParams<{ id: string }>(); const router = useRouter();
  const [days, setDays] = useState<Days>(30); const [advanced, setAdvanced] = useState(false); const [data, setData] = useState<Analytics | null>(null); const [entitlements, setEntitlements] = useState<Entitlements>({}); const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (!id) return; setLoading(true); setError("");
    try { const range = analyticsRange(days); const [rows, ents] = await Promise.all([api<Analytics>(`/psychologist/patients/${id}/analytics/${advanced ? "advanced" : "summary"}?from=${range.from}&to=${range.to}`), api<Entitlements>("/subscriptions/me/entitlements")]); setData(rows); setEntitlements(ents); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar os indicadores."); }
    finally { setLoading(false); }
  }, [id, days, advanced]);
  useEffect(() => { void load(); }, [load]);
  return <Screen>
    <Pressable onPress={() => router.back()}><Text style={styles.back}>← Voltar</Text></Pressable><Title>Indicadores</Title><Subtitle>Leitura descritiva dos registros autorizados. Não representa diagnóstico, risco ou avaliação clínica automatizada.</Subtitle>
    <View style={styles.segment}>{([7,30,90] as const).map((value) => <Pressable key={value} onPress={() => setDays(value)} style={[styles.segmentItem, days === value && styles.segmentActive]}><Text style={[styles.segmentText, days === value && styles.segmentTextActive]}>{value} dias</Text></Pressable>)}</View>
    {entitlements.ADVANCED_ANALYTICS === true ? <Pressable onPress={() => setAdvanced((value) => !value)}><Card><Text style={{ color: colors.primary, fontWeight: "700" }}>{advanced ? "Ver indicadores básicos" : "Ver indicadores avançados"}</Text></Card></Pressable> : null}
    {loading ? <Loading /> : null}{error ? <ErrorText message={error} /> : null}
    {!loading && data ? <>
      {(!data.window.historyComplete || !data.window.periodComplete) ? <Card><Text style={uiStyles.muted}>Este período contém histórico parcial ou dias ainda em andamento. Interprete somente os registros disponíveis.</Text></Card> : null}
      <View style={{ flexDirection: "row", gap: spacing.sm }}><View style={{ flex: 1 }}><Card><Text style={uiStyles.cardTitle}>{data.summary.recordCount}</Text><Text style={uiStyles.muted}>registros</Text></Card></View><View style={{ flex: 1 }}><Card><Text style={uiStyles.cardTitle}>{data.summary.daysWithRecords}</Text><Text style={uiStyles.muted}>dias com registros</Text></Card></View></View>
      <Card><Text style={uiStyles.cardTitle}>Intensidade média</Text><Text style={styles.big}>{data.summary.meanIntensity?.toFixed(1) ?? "—"}</Text><Text style={uiStyles.muted}>Escala de 1 a 5. Dias sem registro não equivalem a intensidade zero.</Text></Card>
      <Card><Text style={uiStyles.cardTitle}>Distribuição das emoções</Text>{data.summary.dataStatus === "INSUFFICIENT_DATA" ? <Empty title="Dados insuficientes" description="Ainda não há registros suficientes neste período." /> : data.summary.frequencies.map((row) => <View key={row.emotionId} style={{ gap: 4 }}><View style={styles.row}><Text>{row.name ?? "Emoção"}</Text><Text style={uiStyles.muted}>{row.count} · {row.percentage.toFixed(1)}%</Text></View><View style={styles.bar}><View style={[styles.fill, { width: `${Math.max(0, Math.min(100, row.percentage))}%` }]} /></View></View>)}</Card>
      {data.variability ? <Card><Text style={uiStyles.cardTitle}>Variabilidade da intensidade</Text><Text>{data.variability.intensityStandardDeviation?.toFixed(2) ?? "Dados insuficientes"}</Text><Text style={uiStyles.muted}>Desvio-padrão populacional, apenas descritivo.</Text></Card> : null}
      {data.comparison ? <Card><Text style={uiStyles.cardTitle}>Comparação com período anterior</Text><Text style={uiStyles.muted}>{data.comparison.status === "COMPARABLE" ? `${data.comparison.recordCountDelta ?? 0} registros de diferença; média de intensidade ${data.comparison.meanIntensityDelta?.toFixed(2) ?? "—"}.` : "Comparação indisponível por dados insuficientes ou período incompleto."}</Text></Card> : null}
    </> : null}
  </Screen>;
}
const styles=StyleSheet.create({back:{color:colors.primary,fontWeight:"700"},segment:{flexDirection:"row",backgroundColor:colors.surfaceMuted,padding:4,borderRadius:radius.pill,gap:4},segmentItem:{flex:1,paddingVertical:10,alignItems:"center",borderRadius:radius.pill},segmentActive:{backgroundColor:colors.surface},segmentText:{color:colors.textMuted,fontWeight:"600"},segmentTextActive:{color:colors.primary},big:{fontSize:32,fontWeight:"700",color:colors.text},row:{flexDirection:"row",justifyContent:"space-between",gap:spacing.sm},bar:{height:8,borderRadius:radius.pill,backgroundColor:colors.surfaceMuted,overflow:"hidden"},fill:{height:8,backgroundColor:colors.primary,borderRadius:radius.pill}});
