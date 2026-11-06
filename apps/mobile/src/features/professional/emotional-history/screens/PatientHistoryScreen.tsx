import { EmotionFace } from "@/features/emotions/components/EmotionFace";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { dateTime } from "@/features/professional/model/psychologist";
import type { EmotionalRecord, Emotion } from "@/lib/types";
import { Empty, ErrorText, Loading, Screen, Subtitle, Title } from "@/shared/ui";
import { colors, radius, spacing } from "@/theme/tokens";
import { emotionLook } from "@/features/emotions/model/emotion-presentation";

export default function PatientHistory() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [records, setRecords] = useState<EmotionalRecord[]>([]);
  const [emotions, setEmotions] = useState<Emotion[]>([]);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const limit = 20;

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true); setError("");
    try {
      const [rows, emotionRows] = await Promise.all([
        api<EmotionalRecord[]>(`/psychologist/patients/${id}/emotional-records?limit=${limit}&offset=${offset}`),
        api<Emotion[]>("/emotions/history"),
      ]);
      setRecords(rows); setEmotions(emotionRows);
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar o histórico."); }
    finally { setLoading(false); }
  }, [id, offset]);

  useEffect(() => { void load(); }, [load]);
  const emotionMap = useMemo(() => new Map(emotions.map((emotion) => [emotion.id, emotion])), [emotions]);
  const variantMap = useMemo(() => new Map(emotions.flatMap((emotion) => emotion.variants.map((variant) => [variant.id, variant.name] as const))), [emotions]);
  if (loading) return <Loading />;

  return (
    <Screen>
      <Pressable onPress={() => router.back()} style={styles.back}><Ionicons name="chevron-back" size={18} color={colors.primary} /><Text style={styles.backText}>Acompanhamento</Text></Pressable>
      <Title>Histórico emocional</Title>
      <Subtitle>Registros disponíveis conforme o vínculo e o consentimento de histórico do paciente.</Subtitle>
      {error ? <ErrorText message={error} /> : null}

      {records.length === 0 ? <Empty title="Nenhum registro nesta página" description={offset ? "Volte para a página anterior." : "Ainda não há registros autorizados para exibição."} /> : (
        <View style={styles.timeline}>
          {records.map((record) => {
            const emotion = emotionMap.get(record.emotionId);
            const variant = record.emotionVariantId ? variantMap.get(record.emotionVariantId) : null;
            const look = emotionLook(emotion?.code ?? "");
            return (
              <View key={record.id} style={styles.item}>
                <View style={styles.dotColumn}><View style={[styles.dot, { backgroundColor: look.foreground, borderColor: look.background }]} /><View style={styles.line} /></View>
                <View style={styles.card}>
                  <View style={styles.row}><View style={[styles.emotionMark, { backgroundColor: look.background }]}><EmotionFace code={emotion?.code ?? ""} size={20} color={look.foreground} /></View><View style={styles.copy}><Text style={styles.emotion}>{emotion?.name ?? "Emoção"}{variant ? ` · ${variant}` : ""}</Text><Text style={styles.date}>{dateTime(record.occurredAt)}</Text></View><View style={styles.intensity}><Text style={styles.intensityValue}>{record.intensity}</Text><Text style={styles.intensityScale}>/5</Text></View></View>
                  {record.context ? <Text style={styles.context}>{record.context}</Text> : <Text style={styles.noContext}>Sem contexto adicional.</Text>}
                </View>
              </View>
            );
          })}
        </View>
      )}

      <View style={styles.pagination}>
        <Pressable disabled={offset === 0} onPress={() => setOffset(Math.max(0, offset - limit))} style={({ pressed }) => [styles.pageButton, offset === 0 && styles.disabled, pressed && styles.pressed]}><Ionicons name="chevron-back" size={17} color={colors.primary} /><Text style={styles.pageText}>Anterior</Text></Pressable>
        <Text style={styles.pageNumber}>Página {Math.floor(offset / limit) + 1}</Text>
        <Pressable disabled={records.length < limit} onPress={() => setOffset(offset + limit)} style={({ pressed }) => [styles.pageButton, records.length < limit && styles.disabled, pressed && styles.pressed]}><Text style={styles.pageText}>Próxima</Text><Ionicons name="chevron-forward" size={17} color={colors.primary} /></Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 2, minHeight: 34 },
  backText: { color: colors.primary, fontSize: 13, fontWeight: "700" },
  timeline: { paddingTop: spacing.xs },
  item: { flexDirection: "row", gap: spacing.sm },
  dotColumn: { width: 12, alignItems: "center" },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 18, backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.primarySoft },
  line: { flex: 1, width: 1, minHeight: 72, backgroundColor: colors.border },
  card: { flex: 1, marginBottom: spacing.sm, padding: spacing.md, gap: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  emotionMark: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  copy: { flex: 1, gap: 2 },
  emotion: { color: colors.text, fontSize: 15, fontWeight: "700" },
  date: { color: colors.textSubtle, fontSize: 11 },
  intensity: { flexDirection: "row", alignItems: "baseline", minWidth: 45, justifyContent: "flex-end" },
  intensityValue: { color: colors.primary, fontSize: 21, fontWeight: "800" },
  intensityScale: { color: colors.textMuted, fontSize: 11, fontWeight: "600" },
  context: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  noContext: { color: colors.textSubtle, fontSize: 12, fontStyle: "italic" },
  pagination: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm, paddingTop: spacing.sm },
  pageButton: { minHeight: 38, flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: spacing.sm, borderRadius: radius.sm, backgroundColor: colors.primaryFaint },
  pageText: { color: colors.primary, fontSize: 12, fontWeight: "700" },
  pageNumber: { color: colors.textMuted, fontSize: 11 },
  disabled: { opacity: 0.35 },
  pressed: { opacity: 0.7 },
});
