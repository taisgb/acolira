import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { api } from "@/lib/api";
import { idempotencyKey } from "@/lib/id";
import type { ToolArtifact, ToolAssignment, ToolCatalogItem, ToolSession, ToolSessionSummary } from "@/lib/types";
import { Button, Card, Empty, ErrorText, Loading, Screen, Subtitle, Title, uiStyles } from "@/components/ui";
import { colors, radius, spacing } from "@/theme/tokens";

type Tab = "available" | "sessions" | "artifacts";

function statusLabel(status: ToolSessionSummary["status"]) {
  if (status === "IN_PROGRESS") return "Em andamento";
  if (status === "COMPLETED") return "Concluída";
  return "Encerrada";
}

export default function ToolsScreen() {
  const router = useRouter();
  const [selfGuided, setSelfGuided] = useState<ToolCatalogItem[]>([]);
  const [therapeutic, setTherapeutic] = useState<ToolCatalogItem[]>([]);
  const [assignments, setAssignments] = useState<ToolAssignment[]>([]);
  const [sessions, setSessions] = useState<ToolSessionSummary[]>([]);
  const [artifacts, setArtifacts] = useState<ToolArtifact[]>([]);
  const [tab, setTab] = useState<Tab>("available");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [self, assignmentRows, sessionRows, artifactRows] = await Promise.all([
        api<ToolCatalogItem[]>("/tools/self-guided"),
        api<ToolAssignment[]>("/me/tool-assignments?limit=100&offset=0"),
        api<ToolSessionSummary[]>("/me/tool-sessions?limit=100&offset=0"),
        api<ToolArtifact[]>("/me/tool-artifacts?limit=100&offset=0"),
      ]);
      setSelfGuided(self); setAssignments(assignmentRows); setSessions(sessionRows); setArtifacts(artifactRows);
      if (assignmentRows.length) {
        try { setTherapeutic(await api<ToolCatalogItem[]>("/therapeutic-tools")); } catch { setTherapeutic([]); }
      } else setTherapeutic([]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível carregar as ferramentas.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const toolByVersion = useMemo(() => new Map([...selfGuided, ...therapeutic].map((tool) => [tool.toolVersionId, tool])), [selfGuided, therapeutic]);
  const activeAssignments = useMemo(() => assignments.filter((item) => item.status === "ACTIVE"), [assignments]);

  async function start(toolVersionId: string, assignmentId?: string, extra?: { artifactVersionId?: string; replaceArtifactId?: string }) {
    setBusy(toolVersionId); setError("");
    try {
      const session = await api<ToolSession>("/tool-sessions", {
        method: "POST",
        headers: { "idempotency-key": idempotencyKey() },
        body: JSON.stringify({ toolVersionId, assignmentId: assignmentId ?? null, ...(extra ?? {}) }),
      });
      router.push({ pathname: "/tools/session/[id]", params: { id: session.id } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível iniciar a atividade.");
    } finally { setBusy(""); }
  }

  async function archive(artifact: ToolArtifact) {
    Alert.alert("Arquivar cartão?", "Ele deixará de aparecer entre seus cartões ativos, mas o histórico será preservado.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Arquivar", style: "destructive", onPress: () => void (async () => {
        setBusy(artifact.id); setError("");
        try { await api(`/tool-artifacts/${artifact.id}/archive`, { method: "POST" }); await load(); }
        catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível arquivar."); }
        finally { setBusy(""); }
      })() },
    ]);
  }

  if (loading) return <Loading />;
  return <Screen>
    <Title>Ferramentas</Title>
    <Subtitle>Práticas de autorregulação e atividades indicadas pela sua psicóloga.</Subtitle>
    <View style={styles.tabs}>
      {(["available", "sessions", "artifacts"] as const).map((item) => <Pressable key={item} onPress={() => setTab(item)} style={[styles.tab, tab === item && styles.tabActive]}><Text style={[styles.tabText, tab === item && styles.tabTextActive]}>{item === "available" ? "Disponíveis" : item === "sessions" ? "Atividades" : "Cartões"}</Text></Pressable>)}
    </View>
    {error ? <ErrorText message={error} /> : null}

    {tab === "available" ? <>
      <Text style={uiStyles.cardTitle}>Para usar quando quiser</Text>
      {selfGuided.length === 0 ? <Empty title="Nenhuma prática disponível" description="As práticas liberadas para sua conta aparecerão aqui." /> : selfGuided.map((tool) => <Card key={tool.id}>
        <Text style={uiStyles.cardTitle}>{tool.definition.name}</Text>
        <Text style={uiStyles.muted}>{tool.definition.description}</Text>
        <Text style={uiStyles.muted}>{tool.definition.estimatedDuration}</Text>
        <Button disabled={busy === tool.toolVersionId} onPress={() => void start(tool.toolVersionId)}>{busy === tool.toolVersionId ? "Iniciando…" : "Iniciar prática"}</Button>
      </Card>)}

      <Text style={uiStyles.cardTitle}>Indicadas pela psicóloga</Text>
      {activeAssignments.length === 0 ? <Empty title="Nenhuma atividade indicada" description="Quando sua psicóloga indicar uma atividade, ela aparecerá aqui." /> : activeAssignments.map((assignment) => {
        const tool = toolByVersion.get(assignment.toolVersionId);
        return <Card key={assignment.id}>
          <Text style={uiStyles.cardTitle}>{tool?.definition.name ?? "Atividade indicada"}</Text>
          {tool?.definition.description ? <Text style={uiStyles.muted}>{tool.definition.description}</Text> : null}
          {assignment.customInstruction ? <Text>{assignment.customInstruction}</Text> : null}
          <Text style={uiStyles.muted}>Disponível desde {new Date(assignment.availableFrom).toLocaleDateString("pt-BR")}{assignment.availableUntil ? ` até ${new Date(assignment.availableUntil).toLocaleDateString("pt-BR")}` : ""}</Text>
          <Button disabled={busy === assignment.toolVersionId} onPress={() => void start(assignment.toolVersionId, assignment.id)}>{busy === assignment.toolVersionId ? "Iniciando…" : "Iniciar atividade"}</Button>
        </Card>;
      })}
    </> : null}

    {tab === "sessions" ? <>
      {sessions.length === 0 ? <Empty title="Nenhuma atividade iniciada" description="Atividades em andamento e concluídas aparecerão aqui." /> : sessions.map((session) => {
        const tool = toolByVersion.get(session.toolVersionId);
        return <Pressable key={session.id} onPress={() => router.push({ pathname: "/tools/session/[id]", params: { id: session.id } })}><Card>
          <View style={styles.row}><Text style={uiStyles.cardTitle}>{tool?.definition.name ?? "Atividade"}</Text><Text style={styles.status}>{statusLabel(session.status)}</Text></View>
          <Text style={uiStyles.muted}>Iniciada em {new Date(session.startedAt).toLocaleString("pt-BR")}</Text>
          <Text style={styles.link}>{session.status === "IN_PROGRESS" ? "Retomar →" : "Ver atividade →"}</Text>
        </Card></Pressable>;
      })}
    </> : null}

    {tab === "artifacts" ? <>
      {artifacts.length === 0 ? <Empty title="Nenhum cartão salvo" description="Algumas ferramentas podem gerar cartões reutilizáveis para você consultar depois." /> : artifacts.map((artifact) => <Card key={artifact.id}>
        <View style={styles.row}><Text style={uiStyles.cardTitle}>{artifact.session.definition.name}</Text><Text style={styles.status}>v{artifact.version}</Text></View>
        <Text style={uiStyles.muted}>{artifact.status === "ACTIVE" ? "Cartão ativo" : "Arquivado"}</Text>
        {artifact.session.artifactContent ? <Text numberOfLines={6}>{Object.values(artifact.session.artifactContent).map((value) => Array.isArray(value) ? value.join(" · ") : typeof value === "object" ? "" : String(value ?? "")).filter(Boolean).join("\n")}</Text> : null}
        {artifact.status === "ACTIVE" ? <>
          <Button disabled={busy === artifact.id} onPress={() => void start(artifact.session.toolVersionId, artifact.session.assignmentId ?? undefined, { artifactVersionId: artifact.versionId })}>Usar cartão</Button>
          <Button variant="secondary" disabled={busy === artifact.id} onPress={() => void start(artifact.session.toolVersionId, artifact.session.assignmentId ?? undefined, { replaceArtifactId: artifact.id })}>Criar nova versão</Button>
          <Button variant="danger" disabled={busy === artifact.id} onPress={() => archive(artifact)}>Arquivar</Button>
        </> : null}
      </Card>)}
    </> : null}
  </Screen>;
}

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", backgroundColor: colors.surfaceMuted, borderRadius: radius.pill, padding: 4, gap: 4 },
  tab: { flex: 1, borderRadius: radius.pill, paddingVertical: 10, alignItems: "center" },
  tabActive: { backgroundColor: colors.surface },
  tabText: { color: colors.textMuted, fontWeight: "600", fontSize: 12 },
  tabTextActive: { color: colors.primary },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  status: { color: colors.primary, fontSize: 12, fontWeight: "700" },
  link: { color: colors.primary, fontWeight: "700", marginTop: spacing.xs },
});
