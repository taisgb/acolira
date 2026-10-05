import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/psychologist";
import type { SessionItem } from "@/lib/types";
import { RemoteAudio } from "@/components/remote-audio";
import { Button, Card, Empty, ErrorText, Loading, Screen, Subtitle, Title, uiStyles } from "@/components/ui";
import { colors, spacing } from "@/theme/tokens";

export default function PatientSessionItems() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [items, setItems] = useState<SessionItem[]>([]);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const limit = 20;
  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true); setError("");
    try { setItems(await api<SessionItem[]>(`/psychologist/patients/${id}/session-items?limit=${limit}&offset=${offset}`)); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar os itens."); }
    finally { setLoading(false); }
  }, [id, offset]);
  useEffect(() => { void load(); }, [load]);
  if (loading) return <Loading />;
  return <Screen>
    <Pressable onPress={() => router.back()}><Text style={{ color: colors.primary, fontWeight: "700" }}>← Voltar</Text></Pressable>
    <Title>Próxima sessão</Title><Subtitle>Conteúdo compartilhado pelo paciente enquanto houver vínculo ativo.</Subtitle>
    {error ? <ErrorText message={error} /> : null}
    {items.length === 0 ? <Empty title="Nenhum item disponível" description="Os assuntos compartilhados para a próxima sessão aparecerão aqui." /> : items.map((item) => <Card key={item.id}>
      <Text style={uiStyles.cardTitle}>{item.type === "TEXT" ? "Anotação" : `Áudio · ${Math.ceil(item.durationSeconds ?? 0)}s`}</Text>
      {item.content ? <Text>{item.content}</Text> : null}
      {item.type === "AUDIO" ? <RemoteAudio getUrl={async () => (await api<{ url: string }>(`/session-items/${item.id}/audio-url`, { method: "POST" })).url} /> : null}
      <Text style={uiStyles.muted}>{dateTime(item.authoredAt)}</Text>
    </Card>)}
    <View style={{ flexDirection: "row", gap: spacing.sm }}><View style={{ flex: 1 }}><Button variant="secondary" disabled={offset === 0} onPress={() => setOffset(Math.max(0, offset - limit))}>Anterior</Button></View><View style={{ flex: 1 }}><Button variant="secondary" disabled={items.length < limit} onPress={() => setOffset(offset + limit)}>Próxima</Button></View></View>
  </Screen>;
}
