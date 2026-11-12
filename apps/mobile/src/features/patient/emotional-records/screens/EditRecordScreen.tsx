import { ContextCategories } from "@/features/emotions/components/ContextCategories";
import { useEffect, useMemo, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { api } from "@/lib/api";
import { uuidV7 } from "@/lib/id";
import type { Emotion, EmotionalRecord } from "@/lib/types";
import { Button, ErrorText, Field, Loading, Screen, Subtitle, Title } from "@/shared/ui";
import { PatientSpaceBar } from "@/features/professional-space/components/ProfessionalSpaceBrand";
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
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!id) return;
    void Promise.all([api<EmotionalRecord>(`/emotional-records/${id}`), api<Emotion[]>("/emotions/history")]).then(([r, e]) => {
      setRecord(r); setEmotions(e); setEmotionId(r.emotionId); setVariantId(r.emotionVariantId); setIntensity(r.intensity); setContext(r.context ?? ""); setContextTags(r.contextTags??[]);
    }).catch(e => setError(e instanceof Error ? e.message : "Não foi possível carregar o registro.")).finally(() => setLoading(false));
  }, [id]);
  const emotion = useMemo(() => emotions.find(e => e.id === emotionId), [emotions, emotionId]);
  async function save() {
    if (!record || !emotionId) return;
    if (!variantId && (emotionId !== record.emotionId || record.emotionVariantId !== null)) {setError("Escolha a palavra que descreve melhor a emoção.");return;}
    if (contextTags.length < 1 || contextTags.length > 4) {setError("Selecione de 1 a 4 categorias.");return;}
    setSaving(true); setError("");
    try {
      await api(`/emotional-records/${record.id}`, { method: "PATCH", body: JSON.stringify({ operationId:uuidV7(), emotionId, emotionVariantId: variantId, intensity, context: context.trim() || null, contextTags, expectedVersion: record.version }) });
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
    <View style={{ gap: spacing.sm }}>{emotions.filter(e => e.isActive !== false || e.id === record?.emotionId).map(item => <Choice key={item.id} label={item.name} selected={emotionId === item.id} onPress={() => { setEmotionId(item.id); setVariantId(item.id === record?.emotionId ? record.emotionVariantId : null); }} />)}</View>
    {emotion ? <><Text style={{ fontWeight: "700", color: colors.text }}>Palavra que descreve melhor</Text><View style={{ gap: spacing.sm }}>{emotion.variants.filter(v => (emotion.isActive !== false && v.isActive !== false) || (emotion.id === record?.emotionId && v.id === record.emotionVariantId)).map(v => <Choice key={v.id} label={v.name} selected={variantId === v.id} onPress={() => setVariantId(v.id)} />)}</View></> : null}
    <Text style={{ fontWeight: "700", color: colors.text }}>Intensidade</Text>
    <View style={{ flexDirection: "row", gap: spacing.sm }}>{[1,2,3,4,5].map(n => <Pressable key={n} onPress={() => setIntensity(n)} style={{ flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center", borderRadius: radius.sm, borderWidth: 1, borderColor: intensity === n ? palette.strong : colors.border, backgroundColor: intensity === n ? palette.soft : colors.surface }}><Text style={{ color: colors.text, fontWeight: "700" }}>{n}</Text></Pressable>)}</View>
    <ContextCategories tags={contextTags} onTags={setContextTags}/>
    <Field label="Contexto" value={context} onChangeText={setContext} multiline maxLength={4000} style={{ minHeight: 120, textAlignVertical: "top" }} />
    <Button accentColor={palette.strong} disabled={saving || contextTags.length < 1} onPress={() => void save()}>{saving ? "Salvando…" : "Salvar alterações"}</Button>
    <Button variant="secondary" onPress={() => router.back()}>Cancelar</Button>
  </Screen>;
}
function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress(): void }) {
  const { palette } = useProfessionalSpace();
  return <Pressable accessibilityRole="radio" accessibilityState={{selected}} accessibilityLabel={label} onPress={onPress} style={{ borderWidth: 1, borderColor: selected ? palette.strong : colors.border, backgroundColor: selected ? palette.soft : colors.surface, borderRadius: radius.md, padding: spacing.md }}><Text style={{ color: colors.text, fontSize: 16, fontWeight: selected ? "700" : "500" }}>{label}</Text></Pressable>;
}
