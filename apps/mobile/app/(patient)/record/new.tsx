import { useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { api } from "@/lib/api";
import { uuidV7 } from "@/lib/id";
import type { Emotion } from "@/lib/types";
import { Button, Card, ErrorText, Field, Loading, Screen, Subtitle, Title, uiStyles } from "@/components/ui";
import { colors, radius, spacing } from "@/theme/tokens";

export default function NewRecordScreen() {
  const [emotions, setEmotions] = useState<Emotion[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const submissionRef=useRef<{fingerprint:string;clientGeneratedId:string;operationId:string;occurredAt:string}|null>(null);
  const [step, setStep] = useState(0); const [emotion, setEmotion] = useState<Emotion | null>(null); const [variantId, setVariantId] = useState<string | null>(null); const [intensity, setIntensity] = useState<number | null>(null); const [context, setContext] = useState(""); const [saving, setSaving] = useState(false);
  useEffect(() => { void api<Emotion[]>("/emotions").then(setEmotions).catch(e => setError(e instanceof Error ? e.message : "Não foi possível carregar as emoções.")).finally(() => setLoading(false)); }, []);
  async function save() { if (!emotion || !intensity) return; setSaving(true); setError(""); try { const base={ emotionId:emotion.id,emotionVariantId:variantId,intensity,context:context.trim()||null }; const fingerprint=JSON.stringify(base); if(!submissionRef.current||submissionRef.current.fingerprint!==fingerprint)submissionRef.current={fingerprint,clientGeneratedId:uuidV7(),operationId:uuidV7(),occurredAt:new Date().toISOString()}; const {clientGeneratedId,operationId,occurredAt}=submissionRef.current; await api("/emotional-records", { method:"POST", body:JSON.stringify({clientGeneratedId,operationId,...base,occurredAt}) }); router.replace("/(patient)/(tabs)"); } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível salvar."); } finally { setSaving(false); } }
  if (loading) return <Loading />;
  return <Screen>
    <Title>Novo registro</Title>
    {step === 0 ? <><Subtitle>Qual emoção está mais presente agora?</Subtitle><View style={{ gap: spacing.sm }}>{emotions.map(item => <Choice key={item.id} label={item.name} selected={emotion?.id === item.id} onPress={() => { setEmotion(item); setVariantId(null); setStep(1); }} />)}</View></> : null}
    {step === 1 && emotion ? <><Subtitle>{emotion.name} — qual palavra descreve melhor?</Subtitle><View style={{ gap: spacing.sm }}>{emotion.variants.map(v => <Choice key={v.id} label={v.name} selected={variantId === v.id} onPress={() => setVariantId(v.id)} />)}</View><Button onPress={() => setStep(2)}>Avançar</Button><Button variant="secondary" onPress={() => setStep(0)}>Voltar</Button></> : null}
    {step === 2 ? <><Subtitle>Qual a intensidade?</Subtitle><View style={{ flexDirection: "row", gap: spacing.sm }}>{[1,2,3,4,5].map(n => <Pressable key={n} onPress={() => setIntensity(n)} style={{ flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center", borderRadius: radius.sm, borderWidth: 1, borderColor: intensity === n ? colors.primary : colors.border, backgroundColor: intensity === n ? colors.primarySoft : colors.surface }}><Text style={{ color: colors.text, fontWeight: "700" }}>{n}</Text></Pressable>)}</View><Button onPress={() => intensity && setStep(3)} disabled={!intensity}>Avançar</Button><Button variant="secondary" onPress={() => setStep(1)}>Voltar</Button></> : null}
    {step === 3 ? <><Subtitle>Quer adicionar algum contexto? É opcional.</Subtitle><Field label="Contexto" value={context} onChangeText={setContext} multiline maxLength={4000} style={{ minHeight: 120, textAlignVertical: "top" }} />{error ? <ErrorText message={error} /> : null}<Button onPress={save} disabled={saving}>{saving ? "Salvando…" : "Salvar registro"}</Button><Button variant="secondary" onPress={() => setStep(2)}>Voltar</Button></> : null}
    {step > 0 && emotion ? <Card><Text style={uiStyles.muted}>Emoção selecionada: {emotion.name}{variantId ? ` • ${emotion.variants.find(v => v.id === variantId)?.name ?? ""}` : ""}{intensity ? ` • ${intensity}/5` : ""}</Text></Card> : null}
    <Button variant="secondary" onPress={() => router.back()}>Cancelar</Button>
  </Screen>;
}

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress(): void }) {
  return <Pressable onPress={onPress} style={{ borderWidth: 1, borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.primarySoft : colors.surface, borderRadius: radius.md, padding: spacing.md }}><Text style={{ color: colors.text, fontSize: 16, fontWeight: selected ? "700" : "500" }}>{label}</Text></Pressable>;
}
