import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { api } from "@/lib/api";
import { idempotencyKey } from "@/lib/id";
import type { ToolArtifact, ToolAssignment, ToolCatalogItem, ToolSession, ToolSessionSummary } from "@/lib/types";
import { Empty, ErrorText, Loading, Screen, SectionHeader, Subtitle, TextButton, Title } from "@/components/ui";
import { colors, radius, spacing } from "@/theme/tokens";

type Tab = "available" | "sessions" | "artifacts";

function statusLabel(status: ToolSessionSummary["status"]) {
  if (status === "IN_PROGRESS") return "Em andamento";
  if (status === "COMPLETED") return "Concluída";
  return "Encerrada";
}

function toolGlyph(name: string) {
  const normalized = name.toLocaleLowerCase("pt-BR");
  if (normalized.includes("respira")) return "∿";
  if (normalized.includes("ground") || normalized.includes("aterr")) return "◎";
  if (normalized.includes("atenção") || normalized.includes("mind")) return "◉";
  if (normalized.includes("pensamento")) return "◇";
  return "✦";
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
    setLoading(true);
    setError("");
    try {
      const [self, assignmentRows, sessionRows, artifactRows] = await Promise.all([
        api<ToolCatalogItem[]>("/tools/self-guided"),
        api<ToolAssignment[]>("/me/tool-assignments?limit=100&offset=0"),
        api<ToolSessionSummary[]>("/me/tool-sessions?limit=100&offset=0"),
        api<ToolArtifact[]>("/me/tool-artifacts?limit=100&offset=0"),
      ]);
      setSelfGuided(self);
      setAssignments(assignmentRows);
      setSessions(sessionRows);
      setArtifacts(artifactRows);
      if (assignmentRows.length) {
        try { setTherapeutic(await api<ToolCatalogItem[]>("/therapeutic-tools")); } catch { setTherapeutic([]); }
      } else {
        setTherapeutic([]);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível carregar as ferramentas.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const toolByVersion = useMemo(() => new Map([...selfGuided, ...therapeutic].map((tool) => [tool.toolVersionId, tool])), [selfGuided, therapeutic]);
  const activeAssignments = useMemo(() => assignments.filter((item) => item.status === "ACTIVE"), [assignments]);

  async function start(toolVersionId: string, assignmentId?: string, extra?: { artifactVersionId?: string; replaceArtifactId?: string }) {
    setBusy(toolVersionId);
    setError("");
    try {
      const session = await api<ToolSession>("/tool-sessions", {
        method: "POST",
        headers: { "idempotency-key": idempotencyKey() },
        body: JSON.stringify({ toolVersionId, assignmentId: assignmentId ?? null, ...(extra ?? {}) }),
      });
      router.push({ pathname: "/tools/session/[id]", params: { id: session.id } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível iniciar a atividade.");
    } finally {
      setBusy("");
    }
  }

  async function archive(artifact: ToolArtifact) {
    Alert.alert("Arquivar cartão?", "Ele deixará de aparecer entre seus cartões ativos, mas o histórico será preservado.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Arquivar", style: "destructive", onPress: () => void (async () => {
        setBusy(artifact.id);
        setError("");
        try {
          await api(`/tool-artifacts/${artifact.id}/archive`, { method: "POST" });
          await load();
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : "Não foi possível arquivar.");
        } finally {
          setBusy("");
        }
      })() },
    ]);
  }

  if (loading) return <Loading />;

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={styles.kicker}>CUIDADO E AUTORREGULAÇÃO</Text>
        <Title>Ferramentas</Title>
        <Subtitle>Práticas curtas para usar no seu ritmo e atividades indicadas no acompanhamento.</Subtitle>
      </View>

      <View style={styles.tabs}>
        {(["available", "sessions", "artifacts"] as const).map((item) => (
          <Pressable key={item} onPress={() => setTab(item)} style={[styles.tab, tab === item && styles.tabActive]}>
            <Text style={[styles.tabText, tab === item && styles.tabTextActive]}>{item === "available" ? "Explorar" : item === "sessions" ? "Em andamento" : "Cartões"}</Text>
          </Pressable>
        ))}
      </View>

      {error ? <ErrorText message={error} /> : null}

      {tab === "available" ? (
        <>
          <View style={styles.section}>
            <SectionHeader title="Para usar quando quiser" />
            {selfGuided.length === 0 ? (
              <Empty title="Nenhuma prática disponível" description="As práticas liberadas para sua conta aparecerão aqui." />
            ) : (
              <View style={styles.toolList}>
                {selfGuided.map((tool) => (
                  <ToolRow
                    key={tool.id}
                    title={tool.definition.name}
                    description={tool.definition.description}
                    duration={tool.definition.estimatedDuration}
                    glyph={toolGlyph(tool.definition.name)}
                    loading={busy === tool.toolVersionId}
                    onPress={() => void start(tool.toolVersionId)}
                  />
                ))}
              </View>
            )}
          </View>

          <View style={styles.section}>
            <SectionHeader title="Indicadas no acompanhamento" />
            {activeAssignments.length === 0 ? (
              <Empty title="Nenhuma atividade indicada" description="Quando uma atividade for indicada no seu acompanhamento, ela aparecerá aqui." />
            ) : (
              <View style={styles.toolList}>
                {activeAssignments.map((assignment) => {
                  const tool = toolByVersion.get(assignment.toolVersionId);
                  const title = tool?.definition.name ?? "Atividade indicada";
                  return (
                    <ToolRow
                      key={assignment.id}
                      title={title}
                      description={assignment.customInstruction || tool?.definition.description || "Atividade indicada no seu acompanhamento."}
                      duration={tool?.definition.estimatedDuration}
                      glyph={toolGlyph(title)}
                      badge="Indicada"
                      loading={busy === assignment.toolVersionId}
                      onPress={() => void start(assignment.toolVersionId, assignment.id)}
                    />
                  );
                })}
              </View>
            )}
          </View>
        </>
      ) : null}

      {tab === "sessions" ? (
        <View style={styles.section}>
          {sessions.length === 0 ? (
            <Empty title="Nenhuma atividade iniciada" description="Atividades em andamento e concluídas aparecerão aqui." />
          ) : (
            <View style={styles.toolList}>
              {sessions.map((session) => {
                const tool = toolByVersion.get(session.toolVersionId);
                const title = tool?.definition.name ?? "Atividade";
                return (
                  <Pressable
                    accessibilityRole="button"
                    key={session.id}
                    onPress={() => router.push({ pathname: "/tools/session/[id]", params: { id: session.id } })}
                    style={({ pressed }) => [styles.sessionRow, pressed && styles.pressed]}
                  >
                    <View style={styles.toolIcon}><Text style={styles.toolGlyph}>{toolGlyph(title)}</Text></View>
                    <View style={styles.toolCopy}>
                      <Text style={styles.toolTitle}>{title}</Text>
                      <Text style={styles.toolMeta}>{statusLabel(session.status)} · {new Date(session.startedAt).toLocaleDateString("pt-BR")}</Text>
                    </View>
                    <Text style={styles.arrow}>→</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      ) : null}

      {tab === "artifacts" ? (
        <View style={styles.section}>
          {artifacts.length === 0 ? (
            <Empty title="Nenhum cartão salvo" description="Algumas ferramentas podem gerar cartões reutilizáveis para você consultar depois." />
          ) : artifacts.map((artifact) => (
            <View key={artifact.id} style={styles.artifactCard}>
              <View style={styles.row}>
                <View style={styles.toolIcon}><Text style={styles.toolGlyph}>◇</Text></View>
                <View style={styles.toolCopy}>
                  <Text style={styles.toolTitle}>{artifact.session.definition.name}</Text>
                  <Text style={styles.toolMeta}>{artifact.status === "ACTIVE" ? "Cartão ativo" : "Arquivado"} · versão {artifact.version}</Text>
                </View>
              </View>
              {artifact.session.artifactContent ? (
                <Text numberOfLines={4} style={styles.artifactContent}>{Object.values(artifact.session.artifactContent).map((value) => Array.isArray(value) ? value.join(" · ") : typeof value === "object" ? "" : String(value ?? "")).filter(Boolean).join("\n")}</Text>
              ) : null}
              {artifact.status === "ACTIVE" ? (
                <View style={styles.inlineActions}>
                  <TextButton disabled={busy === artifact.id} onPress={() => void start(artifact.session.toolVersionId, artifact.session.assignmentId ?? undefined, { artifactVersionId: artifact.versionId })}>Usar cartão</TextButton>
                  <TextButton disabled={busy === artifact.id} onPress={() => void start(artifact.session.toolVersionId, artifact.session.assignmentId ?? undefined, { replaceArtifactId: artifact.id })}>Nova versão</TextButton>
                  <TextButton danger disabled={busy === artifact.id} onPress={() => archive(artifact)}>Arquivar</TextButton>
                </View>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

function ToolRow({ title, description, duration, glyph, badge, loading, onPress }: { title: string; description: string; duration?: string; glyph: string; badge?: string; loading?: boolean; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" disabled={loading} onPress={onPress} style={({ pressed }) => [styles.toolRow, pressed && styles.pressed, loading && styles.disabled]}>
      <View style={styles.toolIcon}><Text style={styles.toolGlyph}>{glyph}</Text></View>
      <View style={styles.toolCopy}>
        <View style={styles.titleLine}>
          <Text numberOfLines={1} style={styles.toolTitle}>{title}</Text>
          {badge ? <Text style={styles.badge}>{badge}</Text> : null}
        </View>
        <Text numberOfLines={2} style={styles.toolDescription}>{description}</Text>
        {duration ? <Text style={styles.toolMeta}>{duration}</Text> : null}
      </View>
      <Text style={styles.arrow}>{loading ? "…" : "→"}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.xs, paddingBottom: spacing.xs },
  kicker: { color: colors.primary, fontSize: 10, fontWeight: "800", letterSpacing: 1.05 },
  tabs: { flexDirection: "row", backgroundColor: colors.surfaceMuted, borderRadius: radius.pill, padding: 4, gap: 4 },
  tab: { flex: 1, borderRadius: radius.pill, paddingVertical: 9, paddingHorizontal: 4, alignItems: "center" },
  tabActive: { backgroundColor: colors.surface, shadowColor: colors.primary, shadowOpacity: 0.05, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  tabText: { color: colors.textMuted, fontWeight: "600", fontSize: 12 },
  tabTextActive: { color: colors.primary, fontWeight: "800" },
  section: { gap: spacing.sm },
  toolList: { borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  toolRow: { minHeight: 100, flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  sessionRow: { minHeight: 78, flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  toolIcon: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors.primaryFaint, alignItems: "center", justifyContent: "center" },
  toolGlyph: { color: colors.primary, fontSize: 22, fontWeight: "500" },
  toolCopy: { flex: 1, gap: 3 },
  titleLine: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  toolTitle: { flexShrink: 1, color: colors.text, fontSize: 15, fontWeight: "700" },
  toolDescription: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  toolMeta: { color: colors.textSubtle, fontSize: 11, fontWeight: "600" },
  badge: { color: colors.primary, backgroundColor: colors.primarySoft, borderRadius: radius.pill, overflow: "hidden", paddingHorizontal: 8, paddingVertical: 3, fontSize: 10, fontWeight: "800" },
  arrow: { color: colors.primary, fontSize: 20 },
  artifactCard: { gap: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  artifactContent: { color: colors.textMuted, fontSize: 13, lineHeight: 19, paddingLeft: 60 },
  inlineActions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md, paddingLeft: 60 },
  pressed: { opacity: 0.76 },
  disabled: { opacity: 0.48 },
});
