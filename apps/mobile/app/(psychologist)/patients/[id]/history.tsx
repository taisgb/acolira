import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/psychologist";
import type { EmotionalRecord, Emotion } from "@/lib/types";
import { Button, Card, Empty, ErrorText, Loading, Screen, Subtitle, Title, uiStyles } from "@/components/ui";
import { colors, spacing } from "@/theme/tokens";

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
        api<Emotion[]>("/emotions"),
      ]);
      setRecords(rows); setEmotions(emotionRows);
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar o histórico."); }
    finally { setLoading(false); }
  }, [id, offset]);
  useEffect(() => { void load(); }, [load]);
  const emotionMap = useMemo(() => new Map(emotions.map((emotion) => [emotion.id, emotion])), [emotions]);
  const variantMap = useMemo(() => new Map(emotions.flatMap((emotion) => emotion.variants.map((variant) => [variant.id, variant.name] as const))), [emotions]);
  if (loading) return <Loading />;
  return <Screen>
    <Pressable onPress={() => router.back()}><Text style={{ color: colors.primary, fontWeight: "700" }}>← Voltar</Text></Pressable>
    <Title>Histórico emocional</Title><Subtitle>Registros disponíveis conforme o vínculo e o consentimento de histórico do paciente.</Subtitle>
    {error ? <ErrorText message={error} /> : null}
    {records.length === 0 ? <Empty title="Nenhum registro nesta página" description={offset ? "Volte para a página anterior." : "Ainda não há registros autorizados para exibição."} /> : records.map((record) => {
      const emotion = emotionMap.get(record.emotionId); const variant = record.emotionVariantId ? variantMap.get(record.emotionVariantId) : null;
      return <Card key={record.id}><Text style={uiStyles.cardTitle}>{emotion?.name ?? "Emoção"}{variant ? ` · ${variant}` : ""}</Text><Text>Intensidade {record.intensity}/5</Text>{record.context ? <Text>{record.context}</Text> : <Text style={uiStyles.muted}>Sem contexto adicional.</Text>}<Text style={uiStyles.muted}>{dateTime(record.occurredAt)}</Text></Card>;
    })}
    <View style={{ flexDirection: "row", gap: spacing.sm }}>
      <View style={{ flex: 1 }}><Button variant="secondary" disabled={offset === 0} onPress={() => setOffset(Math.max(0, offset - limit))}>Anterior</Button></View>
      <View style={{ flex: 1 }}><Button variant="secondary" disabled={records.length < limit} onPress={() => setOffset(offset + limit)}>Próxima</Button></View>
    </View>
  </Screen>;
}
