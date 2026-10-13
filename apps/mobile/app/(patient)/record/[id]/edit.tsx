import { ContextCategories } from "@/components/context-categories";
import { useEffect, useMemo, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { api } from "@/lib/api";
import { uuidV7 } from "@/lib/id";
import type { Emotion, EmotionalRecord } from "@/lib/types";
import { Button, ErrorText, Field, Loading, Screen, Subtitle, Title } from "@/components/ui";
import { PatientSpaceBar } from "@/components/professional-space-brand";
import { colors, radius, spacing } from "@/theme/tokens";
import { useProfessionalSpace } from "@/providers/professional-space-provider";

export default function EditRecordScreen() {
  const { palette } = useProfessionalSpace();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [record, setRecord] = useState<EmotionalRecord | null>(null);
  const [emotions, setEmotions] = useState<Emotion[]>([]);
  const [emotionId, setEmotionId] = useState("");
  const [variantId, setVariantId] = useState<string | null>(null);
  const [intensity, setIntensity] = useState(1);
  const [context, setContext] = useState("");
  const [contextTags,setContextTags]=useState<string[]>([]);
  const [contextAnalysisAllowed,setContextAnalysisAllowed]=useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!id) return;
    void Promise.all([api<EmotionalRecord>(`/emotional-records/${id}`), api<Emotion[]>("/emotions")]).then(([r, e]) => {
      setRecord(r); setEmotions(e); setEmotionId(r.emotionId); setVariantId(r.emotionVariantId); setIntensity(r.intensity); setContext(r.context ?? ""); setContextTags(r.contextTags??[]); setContextAnalysisAllowed(r.contextAnalysisAllowed??false);
    }).catch(e => setError(e instanceof Error ? e.message : "Não foi possível carregar o registro.")).finally(() => setLoading(false));
  }, [id]);
  const emotion = useMemo(() => emotions.find(e => e.id === emotionId), [emotions, emotionId]);
  async function save() {
    if (!record || !emotionId) return;
    setSaving(true); setError("");
    try {
      await api(`/emotional-records/${record.id}`, { method: "PATCH", body: JSON.stringify({ operationId:uuidV7(), emotionId, emotionVariantId: variantId, intensity, context: context.trim() || null, contextTags, contextAnalysisAllowed, expectedVersion: record.version }) });
      router.replace("/(patient)/(tabs)/history");
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setSaving(false); }
  }
  if (loading) return <Loading />;
  return <Screen>
    <PatientSpaceBar />
    <Title>Editar registro</Title><Subtitle>A data e o horário originais são preservados.</Subtitle>
    {error ? <ErrorText message={error} /> : null}
    <Text style={{ fontWeight: "700", color: colors.text }}>Emoção</Text>
    <View style={{ gap: spacing.sm }}>{emotions.map(item => <Choice key={item.id} label={item.name} selected={emotionId === item.id} onPress={() => { setEmotionId(item.id); setVariantId(null); }} />)}</View>
    {emotion ? <><Text style={{ fontWeight: "700", color: colors.text }}>Palavra que descreve melhor</Text><View style={{ gap: spacing.sm }}>{emotion.variants.map(v => <Choice key={v.id} label={v.name} selected={variantId === v.id} onPress={() => setVariantId(v.id)} />)}</View></> : null}
    <Text style={{ fontWeight: "700", color: colors.text }}>Intensidade</Text>
    <View style={{ flexDirection: "row", gap: spacing.sm }}>{[1,2,3,4,5].map(n => <Pressable key={n} onPress={() => setIntensity(n)} style={{ flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center", borderRadius: radius.sm, borderWidth: 1, borderColor: intensity === n ? palette.strong : colors.border, backgroundColor: intensity === n ? palette.soft : colors.surface }}><Text style={{ color: colors.text, fontWeight: "700" }}>{n}</Text></Pressable>)}</View>
    <ContextCategories tags={contextTags} allowed={contextAnalysisAllowed} onTags={setContextTags} onAllowed={setContextAnalysisAllowed}/>
    <Field label="Contexto" value={context} onChangeText={setContext} multiline maxLength={4000} style={{ minHeight: 120, textAlignVertical: "top" }} />
    <Button accentColor={palette.strong} disabled={saving} onPress={() => void save()}>{saving ? "Salvando…" : "Salvar alterações"}</Button>
    <Button variant="secondary" onPress={() => router.back()}>Cancelar</Button>
  </Screen>;
}
function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress(): void }) {
  const { palette } = useProfessionalSpace();
  return <Pressable onPress={onPress} style={{ borderWidth: 1, borderColor: selected ? palette.strong : colors.border, backgroundColor: selected ? palette.soft : colors.surface, borderRadius: radius.md, padding: spacing.md }}><Text style={{ color: colors.text, fontSize: 16, fontWeight: selected ? "700" : "500" }}>{label}</Text></Pressable>;
}
