import { useCallback, useEffect, useMemo, useState } from "react";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { api } from "@/lib/api";
import type { Emotion, EmotionalRecord, Relationship, SessionItem } from "@/lib/types";
import { Brand, Button, Card, Empty, ErrorText, Loading, Screen, Subtitle, Title, uiStyles } from "@/components/ui";
import { useAuth } from "@/providers/auth-provider";
import { colors, radius, spacing } from "@/theme/tokens";

export default function PatientHome() {
  const { user } = useAuth(); const [loading, setLoading] = useState(true); const [error, setError] = useState("");
  const [records, setRecords] = useState<EmotionalRecord[]>([]); const [relationships, setRelationships] = useState<Relationship[]>([]); const [items, setItems] = useState<SessionItem[]>([]); const [emotions, setEmotions] = useState<Emotion[]>([]);
  const load = useCallback(async () => { setLoading(true); setError(""); try { const [r, rel, s, e] = await Promise.all([api<EmotionalRecord[]>("/emotional-records?limit=3"), api<Relationship[]>("/relationships?limit=10"), api<SessionItem[]>("/session-items?limit=3"), api<Emotion[]>("/emotions")]); setRecords(r); setRelationships(rel); setItems(s); setEmotions(e); } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar."); } finally { setLoading(false); } }, []);
  useEffect(() => { void load(); }, [load]);
  const byId = useMemo(() => new Map(emotions.map(e => [e.id, e])), [emotions]);
  const active = relationships.find(r => r.status === "ACTIVE");
  if (loading) return <Loading />;
  return <Screen>
    <Brand /><Title>Olá, {user?.displayName.split(" ")[0]}</Title>
    <Subtitle>Qual emoção está mais presente agora?</Subtitle>
    {error ? <ErrorText message={error} /> : null}
    <Button onPress={() => router.push("/(patient)/record/new")}>Registrar como me sinto</Button>
    {!active ? <Card><Text style={uiStyles.cardTitle}>Você está sem psicóloga vinculada</Text><Text style={uiStyles.muted}>Você pode continuar registrando suas emoções normalmente.</Text></Card> : null}
    <View style={{ gap: spacing.sm }}><Text style={uiStyles.cardTitle}>Últimos registros</Text>{records.length === 0 ? <Empty title="Nenhum registro ainda" description="Seu histórico aparecerá aqui depois do primeiro registro." /> : records.map(record => <Card key={record.id}><View style={{ flexDirection: "row", justifyContent: "space-between", gap: spacing.sm }}><Text style={uiStyles.cardTitle}>{byId.get(record.emotionId)?.name ?? "Emoção registrada"}</Text><Text style={uiStyles.muted}>{record.intensity}/5</Text></View><Text style={uiStyles.muted}>{new Date(record.occurredAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</Text>{record.context ? <Text style={{ color: colors.text, lineHeight: 20 }}>{record.context}</Text> : null}</Card>)}</View>
    <Pressable onPress={() => router.push("/(patient)/(tabs)/session")} style={{ backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: spacing.md, gap: spacing.xs }}><Text style={uiStyles.cardTitle}>Para falar na próxima sessão</Text><Text style={uiStyles.muted}>{items.length ? `${items.length} item(ns) recente(s).` : "Nenhum item recente."} {active ? "Compartilhados com sua psicóloga enquanto houver vínculo ativo." : "Você pode continuar registrando seus itens. O acesso profissional só ocorre com vínculo ativo."}</Text></Pressable>
  </Screen>;
}
