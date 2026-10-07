import { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { api } from "@/lib/api";
import { idempotencyKey, uuidV7 } from "@/lib/id";
import type { Emotion, EmotionalRecord, ToolAssignment, ToolCatalogItem, ToolSession } from "@/lib/types";
import { EmotionHistoryItem } from "@/components/emotion-history-item";
import { PatientSpaceBar } from "@/components/professional-space-brand";
import { ErrorText, Screen, Skeleton, Subtitle, TextButton, Title } from "@/components/ui";
import { formatGroupedRecordDate, historyGroupLabel } from "@/lib/emotion-presentation";
import { colors, radius, spacing } from "@/theme/tokens";
import { useProfessionalSpace } from "@/providers/professional-space-provider";

type FilterMode = "ALL" | 7 | 30 | "EMOTION";

type HistoryGroup = {
  label: string;
  records: EmotionalRecord[];
};

function HistorySkeleton() {
  return (
    <View style={styles.skeletonWrap}>
      <Skeleton height={112} />
      <View style={styles.skeletonFilters}>
        <Skeleton width={74} height={40} />
        <Skeleton width={74} height={40} />
        <Skeleton width={82} height={40} />
      </View>
      {[1, 2, 3].map((key) => <Skeleton key={key} height={82} />)}
    </View>
  );
}

function groupRecords(records: EmotionalRecord[]): HistoryGroup[] {
  const groups = new Map<string, EmotionalRecord[]>();
  const now = new Date();

  for (const record of records) {
    const label = historyGroupLabel(record.occurredAt, now);
    const current = groups.get(label) ?? [];
    current.push(record);
    groups.set(label, current);
  }

  return [...groups.entries()].map(([label, rows]) => ({ label, records: rows }));
}

export default function HistoryScreen() {
  const router = useRouter();
  const { palette } = useProfessionalSpace();
  const [records, setRecords] = useState<EmotionalRecord[]>([]);
  const [emotions, setEmotions] = useState<Emotion[]>([]);
  const [assignments, setAssignments] = useState<ToolAssignment[]>([]);
  const [therapeutic, setTherapeutic] = useState<ToolCatalogItem[]>([]);
  const [filter, setFilter] = useState<FilterMode>(30);
  const [emotionFilterId, setEmotionFilterId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [recordRows, emotionRows, assignmentRows, toolRows] = await Promise.all([
        api<EmotionalRecord[]>("/emotional-records?limit=100"),
        api<Emotion[]>("/emotions"),
        api<ToolAssignment[]>("/me/tool-assignments?limit=100&offset=0").catch(() => []),
        api<ToolCatalogItem[]>("/therapeutic-tools").catch(() => []),
      ]);
      setRecords(recordRows);
      setEmotions(emotionRows);
      setAssignments(assignmentRows);
      setTherapeutic(toolRows);
    } catch {
      setError("Não foi possível carregar seu histórico.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  const byId = useMemo(() => new Map(emotions.map((emotion) => [emotion.id, emotion])), [emotions]);
  const variants = useMemo(
    () => new Map(emotions.flatMap((emotion) => emotion.variants.map((variant) => [variant.id, variant.name] as const))),
    [emotions],
  );
  const tcc = useMemo(() => therapeutic.find((tool) => tool.definition.code === "TCC-001"), [therapeutic]);
  const tccAssignment = useMemo(
    () => tcc ? assignments.find((assignment) => assignment.toolVersionId === tcc.toolVersionId && assignment.status === "ACTIVE") : undefined,
    [assignments, tcc],
  );

  const orderedRecords = useMemo(
    () => [...records].sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()),
    [records],
  );

  const visibleRecords = useMemo(() => {
    if (filter === "ALL") return orderedRecords;
    if (filter === "EMOTION") {
      return emotionFilterId ? orderedRecords.filter((record) => record.emotionId === emotionFilterId) : orderedRecords;
    }

    const cutoff = Date.now() - filter * 24 * 60 * 60 * 1000;
    return orderedRecords.filter((record) => new Date(record.occurredAt).getTime() >= cutoff);
  }, [emotionFilterId, filter, orderedRecords]);

  const meanIntensity = useMemo(() => {
    if (!visibleRecords.length) return null;
    return visibleRecords.reduce((sum, record) => sum + record.intensity, 0) / visibleRecords.length;
  }, [visibleRecords]);

  const topEmotion = useMemo(() => {
    const counts = new Map<string, number>();
    visibleRecords.forEach((record) => counts.set(record.emotionId, (counts.get(record.emotionId) ?? 0) + 1));
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    return top ? byId.get(top[0])?.name ?? null : null;
  }, [visibleRecords, byId]);

  const groups = useMemo(() => groupRecords(visibleRecords), [visibleRecords]);
  const selectedEmotion = emotionFilterId ? byId.get(emotionFilterId) : undefined;

  const summaryLabel = filter === 7
    ? "Últimos 7 dias"
    : filter === 30
      ? "Últimos 30 dias"
      : filter === "EMOTION"
        ? selectedEmotion?.name ?? "Por emoção"
        : "Todos os registros";

  function selectFilter(next: FilterMode) {
    setFilter(next);
    const firstEmotion = emotions[0];
    if (next === "EMOTION" && !emotionFilterId && firstEmotion) setEmotionFilterId(firstEmotion.id);
  }

  function resetFilters() {
    setFilter("ALL");
    setEmotionFilterId(null);
  }

  function openRecord(record: EmotionalRecord) {
    router.push({ pathname: "/record/[id]/edit", params: { id: record.id } });
  }

  function showRecordActions(record: EmotionalRecord) {
    const waiting = busy === record.id;
    if (waiting) return;

    Alert.alert("Ações do registro", "Escolha o que deseja fazer com este registro.", [
      { text: "Editar registro", onPress: () => openRecord(record) },
      ...(tcc && tccAssignment
        ? [{ text: "Trabalhar com este registro", onPress: () => void startFromRecord(record.id) }]
        : []),
      { text: "Excluir registro", style: "destructive" as const, onPress: () => confirmRemove(record) },
      { text: "Cancelar", style: "cancel" as const },
    ]);
  }

  function confirmRemove(record: EmotionalRecord) {
    Alert.alert(
      "Excluir registro?",
      "Este registro será removido do seu histórico.",
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Excluir", style: "destructive", onPress: () => void removeRecord(record) },
      ],
    );
  }

  async function removeRecord(record: EmotionalRecord) {
    setBusy(record.id);
    setError("");
    try {
      await api<void>(`/emotional-records/${record.id}?expectedVersion=${record.version}&operationId=${uuidV7()}`, { method: "DELETE" });
      setRecords((current) => current.filter((item) => item.id !== record.id));
    } catch {
      setError("Não foi possível excluir o registro. Tente novamente.");
    } finally {
      setBusy("");
    }
  }

  async function startFromRecord(recordId: string) {
    if (!tcc || !tccAssignment) return;
    setBusy(recordId);
    setError("");
    try {
      const session = await api<ToolSession>("/tool-sessions", {
        method: "POST",
        headers: { "idempotency-key": idempotencyKey() },
        body: JSON.stringify({ toolVersionId: tcc.toolVersionId, assignmentId: tccAssignment.id, sourceEmotionalRecordId: recordId }),
      });
      router.push({ pathname: "/tools/session/[id]", params: { id: session.id } });
    } catch {
      setError("Não foi possível iniciar a atividade a partir deste registro.");
    } finally {
      setBusy("");
    }
  }

  return (
    <Screen>
      <PatientSpaceBar />
      <View style={styles.header}>
        <Title>Histórico emocional</Title>
        <Subtitle>Acompanhe seus registros ao longo do tempo.</Subtitle>
      </View>

      {error ? (
        <View style={styles.errorWrap}>
          <ErrorText message={error} />
          <TextButton accentColor={palette.strong} onPress={() => void load()}>Tentar novamente</TextButton>
        </View>
      ) : null}

      {loading ? <HistorySkeleton /> : (
        <>
          <View style={[styles.summary, { backgroundColor: palette.faint, borderColor: palette.border }]}>
            <Text style={[styles.summaryKicker, { color: palette.strong }]}>{summaryLabel}</Text>
            <View style={styles.summaryMetrics}>
              <View style={styles.summaryMetric}>
                <Text style={styles.summaryValue}>{visibleRecords.length}</Text>
                <Text style={styles.summaryLabel}>registros</Text>
              </View>
              <View style={[styles.summaryMetric, styles.summaryMetricBorder]}>
                <Text numberOfLines={1} style={styles.summaryEmotion}>{topEmotion ?? "—"}</Text>
                <Text style={styles.summaryLabel}>mais frequente</Text>
              </View>
              <View style={[styles.summaryMetric, styles.summaryMetricBorder]}>
                <Text style={styles.summaryValue}>{meanIntensity === null ? "—" : `${meanIntensity.toFixed(1).replace(".", ",")}/5`}</Text>
                <Text style={styles.summaryLabel}>intensidade média</Text>
              </View>
            </View>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
            accessibilityRole="tablist"
          >
            <FilterChip label="Todos" selected={filter === "ALL"} accentColor={palette.strong} onPress={() => selectFilter("ALL")} />
            <FilterChip label="7 dias" selected={filter === 7} accentColor={palette.strong} onPress={() => selectFilter(7)} />
            <FilterChip label="30 dias" selected={filter === 30} accentColor={palette.strong} onPress={() => selectFilter(30)} />
            <FilterChip label="Por emoção" selected={filter === "EMOTION"} accentColor={palette.strong} onPress={() => selectFilter("EMOTION")} />
          </ScrollView>

          {filter === "EMOTION" && emotions.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.emotionFilterRow}>
              {emotions.map((emotion) => (
                <FilterChip
                  key={emotion.id}
                  label={emotion.name}
                  compact
                  accentColor={palette.strong}
                  selected={emotionFilterId === emotion.id}
                  onPress={() => setEmotionFilterId(emotion.id)}
                />
              ))}
            </ScrollView>
          ) : null}

          {visibleRecords.length === 0 ? (
            <HistoryEmptyState
              hasAnyRecords={records.length > 0}
              accentColor={palette.strong}
              accentSoft={palette.soft}
              onPress={records.length > 0 ? resetFilters : () => router.push("/(patient)/record/new")}
            />
          ) : (
            <View style={styles.groups}>
              {groups.map((group) => (
                <View key={group.label} style={styles.group}>
                  <Text style={styles.groupTitle}>{group.label}</Text>
                  <View style={styles.groupList}>
                    {group.records.map((record, index) => {
                      const emotion = byId.get(record.emotionId);
                      const emotionName = emotion?.name ?? "Emoção registrada";
                      const variantName = record.emotionVariantId ? variants.get(record.emotionVariantId) : null;
                      return (
                        <EmotionHistoryItem
                          key={record.id}
                          emotionName={emotionName}
                          variantName={variantName}
                          intensity={record.intensity}
                          occurredAt={record.occurredAt}
                          dateLabel={formatGroupedRecordDate(record.occurredAt, group.label)}
                          context={record.context}
                          divider={index !== group.records.length - 1}
                          onPress={() => openRecord(record)}
                          onMorePress={() => showRecordActions(record)}
                        />
                      );
                    })}
                  </View>
                </View>
              ))}
            </View>
          )}
        </>
      )}
    </Screen>
  );
}

function FilterChip({ label, selected, compact = false, accentColor, onPress }: { label: string; selected: boolean; compact?: boolean; accentColor: string; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        compact && styles.chipCompact,
        selected && styles.chipSelected,
        selected ? { backgroundColor: accentColor, borderColor: accentColor } : null,
        pressed && styles.chipPressed,
      ]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function HistoryEmptyState({ hasAnyRecords, accentColor, accentSoft, onPress }: { hasAnyRecords: boolean; accentColor: string; accentSoft: string; onPress(): void }) {
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: accentSoft }]}>
        <Ionicons name={hasAnyRecords ? "filter-outline" : "time-outline"} size={22} color={accentColor} />
      </View>
      <Text style={styles.emptyTitle}>{hasAnyRecords ? "Nenhum registro encontrado" : "Ainda não há registros por aqui"}</Text>
      <Text style={styles.emptyText}>
        {hasAnyRecords
          ? "Não encontramos registros para este filtro."
          : "Quando você fizer seus check-ins, eles aparecerão neste histórico."}
      </Text>
      <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.emptyButton, { backgroundColor: accentColor }, pressed && styles.emptyButtonPressed]}>
        <Text style={styles.emptyButtonText}>{hasAnyRecords ? "Limpar filtros" : "Fazer um registro"}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: 4, marginBottom: spacing.xs },
  errorWrap: { gap: 2 },
  skeletonWrap: { gap: spacing.md },
  skeletonFilters: { flexDirection: "row", gap: spacing.sm },

  summary: {
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
    backgroundColor: colors.primaryFaint,
    borderWidth: 1,
    borderColor: colors.primarySoft,
  },
  summaryKicker: { color: colors.primary, fontSize: 11, lineHeight: 15, fontWeight: "800", letterSpacing: 0.6, textTransform: "uppercase" },
  summaryMetrics: { flexDirection: "row", alignItems: "stretch" },
  summaryMetric: { flex: 1, minWidth: 0, justifyContent: "center", gap: 2, paddingHorizontal: spacing.sm },
  summaryMetricBorder: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.border },
  summaryValue: { color: colors.text, fontSize: 18, lineHeight: 23, fontWeight: "800" },
  summaryEmotion: { color: colors.text, fontSize: 14, lineHeight: 23, fontWeight: "800" },
  summaryLabel: { color: colors.textMuted, fontSize: 9, lineHeight: 13 },

  filterRow: { gap: spacing.xs, paddingRight: spacing.lg },
  emotionFilterRow: { gap: spacing.xs, paddingRight: spacing.lg },
  chip: {
    minHeight: 40,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 15,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipCompact: { minHeight: 36, paddingHorizontal: 13 },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipPressed: { opacity: 0.78 },
  chipText: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  chipTextSelected: { color: "#FFFFFF" },

  groups: { gap: spacing.lg },
  group: { gap: spacing.sm },
  groupTitle: { color: colors.text, fontSize: 14, lineHeight: 19, fontWeight: "800" },
  groupList: {
    borderRadius: radius.md,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },

  empty: {
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
  emptyIcon: { width: 46, height: 46, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", backgroundColor: colors.primarySoft },
  emptyTitle: { color: colors.text, fontSize: 17, lineHeight: 22, fontWeight: "700", textAlign: "center" },
  emptyText: { maxWidth: 300, color: colors.textMuted, fontSize: 13, lineHeight: 19, textAlign: "center" },
  emptyButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: spacing.lg, borderRadius: radius.pill, backgroundColor: colors.primary, marginTop: spacing.xs },
  emptyButtonPressed: { opacity: 0.8 },
  emptyButtonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
});
