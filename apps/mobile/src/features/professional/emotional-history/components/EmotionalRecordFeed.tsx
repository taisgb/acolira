import { EmotionFace } from "@/features/emotions/components/EmotionFace";
import { emotionLook } from "@/features/emotions/model/emotion-presentation";
import { dateTime } from "@/features/professional/model/psychologist";
import { api } from "@/lib/api";
import type { Emotion, EmotionalRecord } from "@/lib/types";
import { Empty, ErrorText, Skeleton, TextButton } from "@/shared/ui";
import { colors, radius, spacing } from "@/theme/tokens";
import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

const PAGE = 20;

/** Feed cronológico dos registros autorizados, com o EmotionFace oficial. */
export function EmotionalRecordFeed({ patientId, from, accent }: { patientId: string; from: string | null; accent: string }) {
  const [records, setRecords] = useState<EmotionalRecord[]>([]);
  const [emotions, setEmotions] = useState<Emotion[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const generation = useRef(0);
  const query = (offset: number) => `/psychologist/patients/${patientId}/emotional-records?limit=${PAGE}&offset=${offset}${from ? `&from=${encodeURIComponent(from)}` : ""}`;

  useEffect(() => {
    const current = ++generation.current;
    setLoading(true); setError(""); setRecords([]); setHasMore(false);
    void Promise.all([api<EmotionalRecord[]>(query(0)), api<Emotion[]>("/emotions/history")])
      .then(([rows, catalog]) => { if (current !== generation.current) return; setRecords(rows); setEmotions(catalog); setHasMore(rows.length === PAGE); })
      .catch(e => { if (current === generation.current) setError(e instanceof Error ? e.message : "Não foi possível carregar o histórico."); })
      .finally(() => { if (current === generation.current) setLoading(false); });
    return () => { generation.current++; };
  }, [patientId, from, refresh]);

  async function loadMore() {
    if (loadingMore || !hasMore) return;
    const current = generation.current;
    setLoadingMore(true);
    try {
      const rows = await api<EmotionalRecord[]>(query(records.length));
      if (current !== generation.current) return;
      setRecords(previous => [...previous, ...rows]); setHasMore(rows.length === PAGE);
    } catch (e) { if (current === generation.current) setError(e instanceof Error ? e.message : "Não foi possível carregar mais registros."); }
    finally { if (current === generation.current) setLoadingMore(false); }
  }

  const emotionMap = useMemo(() => new Map(emotions.map(emotion => [emotion.id, emotion])), [emotions]);
  const variantMap = useMemo(() => new Map(emotions.flatMap(emotion => emotion.variants.map(variant => [variant.id, variant.name] as const))), [emotions]);

  if (loading) return <View style={styles.list}><Skeleton height={76}/><Skeleton height={76}/><Skeleton height={76}/></View>;
  if (error && !records.length) return <View><ErrorText message={error}/><TextButton onPress={() => setRefresh(v => v + 1)}>Tentar novamente</TextButton></View>;
  if (!records.length) return <Empty title="Nenhum registro no período" description="Ainda não há registros autorizados para exibição neste período."/>;

  return <View style={styles.list}>
    {records.map(record => {
      const emotion = emotionMap.get(record.emotionId);
      const variant = record.emotionVariantId ? variantMap.get(record.emotionVariantId) : null;
      const look = emotionLook(emotion?.code ?? "");
      return <View key={record.id} style={styles.card} accessible accessibilityLabel={`${emotion?.name ?? "Emoção"}${variant ? `, ${variant}` : ""}, intensidade ${record.intensity} de 5, ${dateTime(record.occurredAt)}`}>
        <View style={styles.row}>
          <View style={[styles.mark, { backgroundColor: look.background }]}><EmotionFace code={emotion?.code ?? ""} size={22} color={look.foreground}/></View>
          <View style={styles.copy}>
            <Text style={styles.emotion}>{emotion?.name ?? "Emoção"}{variant ? ` · ${variant}` : ""}</Text>
            <Text style={styles.date}>{dateTime(record.occurredAt)}</Text>
          </View>
          <Text style={[styles.intensity, { color: accent }]}>{record.intensity}<Text style={styles.scale}>/5</Text></Text>
        </View>
        {record.context ? <Text style={styles.context}>{record.context}</Text> : null}
      </View>;
    })}
    {error ? <ErrorText message={error}/> : null}
    {hasMore ? <TextButton disabled={loadingMore} onPress={() => void loadMore()}>{loadingMore ? "Carregando…" : "Carregar mais"}</TextButton> : null}
  </View>;
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  card: { padding: spacing.md, gap: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  mark: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  copy: { flex: 1, gap: 2 },
  emotion: { color: colors.text, fontSize: 15, fontWeight: "700" },
  date: { color: colors.textSubtle, fontSize: 11 },
  intensity: { fontSize: 20, fontWeight: "800" },
  scale: { fontSize: 11, color: colors.textMuted, fontWeight: "600" },
  context: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
});
