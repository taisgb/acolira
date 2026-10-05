import { useEffect, useMemo, useState } from "react";
import { Alert, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { api } from "@/lib/api";
import { idempotencyKey, uuidV7 } from "@/lib/id";
import type { Emotion, EmotionalRecord, ToolAssignment, ToolCatalogItem, ToolSession } from "@/lib/types";
import { Button, Card, Empty, ErrorText, Loading, Screen, Subtitle, Title, uiStyles } from "@/components/ui";
import { spacing } from "@/theme/tokens";

export default function HistoryScreen() {
  const router = useRouter();
  const [records, setRecords] = useState<EmotionalRecord[]>([]);
  const [emotions, setEmotions] = useState<Emotion[]>([]);
  const [assignments, setAssignments] = useState<ToolAssignment[]>([]);
  const [therapeutic, setTherapeutic] = useState<ToolCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void Promise.all([
      api<EmotionalRecord[]>("/emotional-records?limit=100"),
      api<Emotion[]>("/emotions"),
      api<ToolAssignment[]>("/me/tool-assignments?limit=100&offset=0").catch(() => []),
      api<ToolCatalogItem[]>("/therapeutic-tools").catch(() => []),
    ]).then(([recordRows, emotionRows, assignmentRows, toolRows]) => {
      setRecords(recordRows); setEmotions(emotionRows); setAssignments(assignmentRows); setTherapeutic(toolRows);
    }).catch((cause) => setError(cause instanceof Error ? cause.message : "Não foi possível carregar.")).finally(() => setLoading(false));
  }, []);

  const byId = useMemo(() => new Map(emotions.map((emotion) => [emotion.id, emotion])), [emotions]);
  const variants = useMemo(() => new Map(emotions.flatMap((emotion) => emotion.variants.map((variant) => [variant.id, variant.name] as const))), [emotions]);
  const tcc = useMemo(() => therapeutic.find((tool) => tool.definition.code === "TCC-001"), [therapeutic]);
  const tccAssignment = useMemo(() => tcc ? assignments.find((assignment) => assignment.toolVersionId === tcc.toolVersionId && assignment.status === "ACTIVE") : undefined, [assignments, tcc]);

  function confirmRemove(record: EmotionalRecord) {
    Alert.alert("Excluir registro", "Este registro será removido do seu histórico. A exclusão respeita as regras de sincronização e auditoria do Acolira.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Excluir", style: "destructive", onPress: () => void removeRecord(record) },
    ]);
  }

  async function removeRecord(record: EmotionalRecord) {
    setBusy(record.id); setError("");
    try {
      await api<void>(`/emotional-records/${record.id}?expectedVersion=${record.version}&operationId=${uuidV7()}`, { method: "DELETE" });
      setRecords((current) => current.filter((item) => item.id !== record.id));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível excluir o registro."); }
    finally { setBusy(""); }
  }

  async function startFromRecord(recordId: string) {
    if (!tcc || !tccAssignment) return;
    setBusy(recordId); setError("");
    try {
      const session = await api<ToolSession>("/tool-sessions", {
        method: "POST",
        headers: { "idempotency-key": idempotencyKey() },
        body: JSON.stringify({ toolVersionId: tcc.toolVersionId, assignmentId: tccAssignment.id, sourceEmotionalRecordId: recordId }),
      });
      router.push({ pathname: "/tools/session/[id]", params: { id: session.id } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível iniciar a atividade a partir deste registro.");
    } finally { setBusy(""); }
  }

  if (loading) return <Loading />;
  return <Screen>
    <Title>Histórico</Title>
    <Subtitle>Seus registros emocionais em ordem recente.</Subtitle>
    {error ? <ErrorText message={error} /> : null}
    {records.length === 0 ? <Empty title="Sem registros" description="Quando você registrar uma emoção, ela aparecerá aqui." /> : records.map((record) => <Card key={record.id}>
      <Text style={uiStyles.cardTitle}>{byId.get(record.emotionId)?.name ?? "Emoção registrada"}{record.emotionVariantId ? ` • ${variants.get(record.emotionVariantId) ?? ""}` : ""}</Text>
      <Text style={uiStyles.muted}>Intensidade {record.intensity}/5 • {new Date(record.occurredAt).toLocaleString("pt-BR")}</Text>
      {record.context ? <Text>{record.context}</Text> : null}
      <View style={{ gap: spacing.sm }}>
        {tcc && tccAssignment ? <Button variant="secondary" disabled={busy === record.id} onPress={() => void startFromRecord(record.id)}>{busy === record.id ? "Abrindo…" : "Trabalhar este registro"}</Button> : null}
        <Button variant="secondary" disabled={busy === record.id} onPress={() => router.push({ pathname: "/record/[id]/edit", params: { id: record.id } })}>Editar</Button>
        <Button variant="danger" disabled={busy === record.id} onPress={() => confirmRemove(record)}>Excluir</Button>
      </View>
    </Card>)}
  </Screen>;
}
