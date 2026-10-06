import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Text, View } from "react-native";
import { api, apiBinary } from "@/lib/api";
import type { SessionItem } from "@/lib/types";
import { VoiceNoteRecorder } from "@/components/voice-note-recorder";
import { RemoteAudio } from "@/components/remote-audio";
import { Button, Card, Empty, ErrorText, Field, Loading, Screen, Subtitle, Title, uiStyles } from "@/components/ui";
import { spacing } from "@/theme/tokens";
import { uuidV7 } from "@/lib/id";

export default function SessionItemsScreen() {
  const textCreateRef=useRef<{content:string;authoredAt:string;clientGeneratedId:string;operationId:string}|null>(null);
  const [items, setItems] = useState<SessionItem[]>([]);
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [editingText, setEditingText] = useState("");
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setItems(await api<SessionItem[]>("/session-items?limit=100")); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function add() {
    if (!content.trim()) return;
    setSaving(true); setError("");
    try {
      const value=content.trim(); if(!textCreateRef.current||textCreateRef.current.content!==value)textCreateRef.current={content:value,authoredAt:new Date().toISOString(),clientGeneratedId:uuidV7(),operationId:uuidV7()};
      await api("/session-items", { method:"POST", body:JSON.stringify(textCreateRef.current) });
      textCreateRef.current=null; setContent(""); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setSaving(false); }
  }

  async function uploadAudio(wav: ArrayBuffer) {
    setError("");
    const authoredAt=new Date().toISOString(),clientGeneratedId=uuidV7(),operationId=uuidV7();
    await apiBinary(`/session-items/audio?authoredAt=${encodeURIComponent(authoredAt)}&clientGeneratedId=${clientGeneratedId}&operationId=${operationId}`, wav, "audio/wav");
    await load();
  }

  async function update(item: SessionItem) {
    if (!editingText.trim()) return;
    setBusyId(item.id); setError("");
    try {
      await api(`/session-items/${item.id}`, { method: "PATCH", body: JSON.stringify({ content: editingText.trim(), expectedVersion: item.version, operationId:uuidV7() }) });
      setEditingId(""); setEditingText(""); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível atualizar."); }
    finally { setBusyId(""); }
  }

  function confirmRemove(item: SessionItem) {
    Alert.alert("Excluir item", "Este item será removido do seu espaço e deixará de ficar disponível pelo vínculo atual.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Excluir", style: "destructive", onPress: () => void remove(item) },
    ]);
  }

  async function remove(item: SessionItem) {
    setBusyId(item.id); setError("");
    try {
      await api<void>(`/session-items/${item.id}?expectedVersion=${item.version}&operationId=${uuidV7()}`, { method: "DELETE" });
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível excluir."); }
    finally { setBusyId(""); }
  }

  if (loading) return <Loading />;
  return <Screen>
    <Title>Para falar na próxima sessão</Title>
    <Subtitle>Os itens desta área são compartilhados com quem acompanha você enquanto o vínculo estiver ativo.</Subtitle>
    <Field label="Novo item" value={content} onChangeText={(value)=>{setContent(value);if(textCreateRef.current?.content!==value.trim())textCreateRef.current=null;}} multiline maxLength={10000} style={{ minHeight: 110, textAlignVertical: "top" }} />
    {error ? <ErrorText message={error} /> : null}
    <Button onPress={() => void add()} disabled={saving || !content.trim()}>{saving ? "Salvando…" : "Salvar texto"}</Button>
    <VoiceNoteRecorder onReady={async (wav) => uploadAudio(wav)} />
    {items.length === 0 ? <Empty title="Nenhum item salvo" description="Use este espaço para registrar assuntos que você quer retomar na próxima sessão. Quando houver vínculo ativo, o conteúdo é compartilhado com quem acompanha você." /> : items.map((item) => <Card key={item.id}>
      <Text style={uiStyles.cardTitle}>{item.type === "TEXT" ? "Anotação" : `Áudio · ${Math.ceil(item.durationSeconds ?? 0)}s`}</Text>
      {item.type === "TEXT" && editingId === item.id ? <>
        <Field label="Editar item" value={editingText} onChangeText={setEditingText} multiline maxLength={10000} style={{ minHeight: 100, textAlignVertical: "top" }} />
        <View style={{ gap: spacing.sm }}>
          <Button disabled={busyId === item.id || !editingText.trim()} onPress={() => void update(item)}>{busyId === item.id ? "Salvando…" : "Salvar alterações"}</Button>
          <Button variant="secondary" onPress={() => { setEditingId(""); setEditingText(""); }}>Cancelar</Button>
        </View>
      </> : item.content ? <Text>{item.content}</Text> : null}
      {item.type === "AUDIO" ? <RemoteAudio getUrl={async () => (await api<{ url: string }>(`/session-items/${item.id}/audio-url`, { method: "POST" })).url} /> : null}
      <Text style={uiStyles.muted}>{new Date(item.authoredAt).toLocaleString("pt-BR")}</Text>
      <View style={{ gap: spacing.sm }}>
        {item.type === "TEXT" && editingId !== item.id ? <Button variant="secondary" onPress={() => { setEditingId(item.id); setEditingText(item.content ?? ""); }}>Editar</Button> : null}
        <Button variant="danger" disabled={busyId === item.id} onPress={() => confirmRemove(item)}>Excluir</Button>
      </View>
    </Card>)}
  </Screen>;
}
