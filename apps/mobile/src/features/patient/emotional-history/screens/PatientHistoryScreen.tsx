import { EmotionFace } from "@/features/emotions/components/EmotionFace";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useCallback, useMemo, useRef, useState, type ComponentProps } from "react";
import {
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { ProfessionalSpaceMark } from "@/features/professional-space/components/ProfessionalSpaceBrand";
import { contextLabels } from "@/features/emotions/components/ContextCategories";
import { ErrorText, Skeleton, TextButton } from "@/shared/ui";
import { api } from "@/lib/api";
import { emotionLook, formatRecordTime, intensityLabel } from "@/features/emotions/model/emotion-presentation";
import { idempotencyKey, uuidV7 } from "@/lib/id";
import type { Emotion, EmotionalRecord, ToolAssignment, ToolCatalogItem, ToolSession } from "@/lib/types";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import { colors } from "@/theme/tokens";

/**
 * Histórico do paciente: calendário semanal editorial, mês expandível, filtros,
 * detalhes e ações preservadas. Cores das emoções sempre derivadas do catálogo,
 * nunca da cor de personalização da psicóloga.
 */
type FilterMode = "ALL" | 7 | 30 | "EMOTION";
type IconName = ComponentProps<typeof Ionicons>["name"];

type DayGroup = { key: string; date: Date; items: EmotionalRecord[] };
const weekdayLabels = ["SEG", "TER", "QUA", "QUI", "SEX", "SÁB", "DOM"];
const oneDay = 24 * 60 * 60 * 1000;
const serif = Platform.select({ ios: "Georgia", android: "serif", web: "Georgia", default: "serif" });

function localDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
}
function addDays(date: Date, amount: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount, 12);
}
function startOfWeek(date: Date) {
  return addDays(localDay(date), -((date.getDay() + 6) % 7));
}
function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function dateFromRecord(value: string): Date | null {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? localDay(date) : null;
}
function monthLabel(date: Date) {
  const name = date.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return name.charAt(0).toLocaleUpperCase("pt-BR") + name.slice(1);
}
function fullDateLabel(date: Date) {
  const value = date.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return value.charAt(0).toLocaleUpperCase("pt-BR") + value.slice(1);
}
function shiftMonth(date: Date, amount: number) {
  const target = new Date(date.getFullYear(), date.getMonth() + amount, 1, 12);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(date.getDate(), last));
  return target;
}
function monthCells(date: Date) {
  const first = new Date(date.getFullYear(), date.getMonth(), 1, 12);
  const offset = (first.getDay() + 6) % 7;
  const days = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const rows = Math.ceil((offset + days) / 7);
  return Array.from({ length: rows * 7 }, (_, i) => addDays(first, i - offset));
}
function countLabel(count: number) {
  return `${count} ${count === 1 ? "registro" : "registros"}`;
}

export default function HistoryScreen() {
  const router = useRouter();
  const { palette, space } = useProfessionalSpace();
  const { width } = useWindowDimensions();
  const isCompact = width < 375;
  const loadedOnce = useRef(false);
  const initializedDate = useRef(false);
  const [records, setRecords] = useState<EmotionalRecord[]>([]);
  const [emotions, setEmotions] = useState<Emotion[]>([]);
  const [assignments, setAssignments] = useState<ToolAssignment[]>([]);
  const [therapeutic, setTherapeutic] = useState<ToolCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [selectedDate, setSelectedDate] = useState(() => localDay(new Date()));
  const [expandedMonth, setExpandedMonth] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [filter, setFilter] = useState<FilterMode>("ALL");
  const [emotionFilterId, setEmotionFilterId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!loadedOnce.current) setLoading(true);
    setError("");
    try {
      const [recordRows, emotionRows, assignmentRows, toolRows] = await Promise.all([
        api<EmotionalRecord[]>("/emotional-records?limit=100"),
        api<Emotion[]>("/emotions/history"),
        api<ToolAssignment[]>("/me/tool-assignments?limit=100&offset=0").catch(() => []),
        api<ToolCatalogItem[]>("/therapeutic-tools").catch(() => []),
      ]);
      setRecords(recordRows);
      setEmotions(emotionRows);
      setAssignments(assignmentRows);
      setTherapeutic(toolRows);
      if (!initializedDate.current && recordRows.length > 0) {
        const latest = recordRows
          .map((row) => dateFromRecord(row.occurredAt))
          .filter((value): value is Date => value !== null)
          .sort((a, b) => b.getTime() - a.getTime())[0];
        if (latest) { setSelectedDate(latest); initializedDate.current = true; }
      }
      loadedOnce.current = true;
    } catch {
      setError("Não foi possível atualizar seu histórico. Tente novamente.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const byId = useMemo(() => new Map(emotions.map((emotion) => [emotion.id, emotion])), [emotions]);
  const variants = useMemo(() => new Map(
    emotions.flatMap((emotion) => emotion.variants.map((variant) => [variant.id, variant.name] as const)),
  ), [emotions]);
  const tcc = useMemo(() => therapeutic.find((tool) => tool.definition.code === "TCC-001"), [therapeutic]);
  const tccAssignment = useMemo(() => tcc
    ? assignments.find((assignment) => assignment.toolVersionId === tcc.toolVersionId && assignment.status === "ACTIVE")
    : undefined, [tcc, assignments]);

  const orderedRecords = useMemo(() => [...records].sort(
    (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime(),
  ), [records]);
  const visibleRecords = useMemo(() => {
    if (filter === "ALL") return orderedRecords;
    if (filter === "EMOTION") return emotionFilterId
      ? orderedRecords.filter((record) => record.emotionId === emotionFilterId)
      : orderedRecords;
    const cutoff = Date.now() - filter * oneDay;
    return orderedRecords.filter((record) => new Date(record.occurredAt).getTime() >= cutoff);
  }, [orderedRecords, filter, emotionFilterId]);
  const recordsByDate = useMemo(() => {
    const map = new Map<string, EmotionalRecord[]>();
    for (const item of visibleRecords) {
      const day = dateFromRecord(item.occurredAt);
      if (!day) continue;
      const key = dateKey(day);
      const rows = map.get(key) ?? [];
      rows.push(item);
      map.set(key, rows);
    }
    return map;
  }, [visibleRecords]);
  const currentMonthRecords = useMemo(() => visibleRecords.filter((record) => {
    const date = dateFromRecord(record.occurredAt);
    return date?.getMonth() === selectedDate.getMonth() && date.getFullYear() === selectedDate.getFullYear();
  }), [visibleRecords, selectedDate]);
  const average = currentMonthRecords.length
    ? currentMonthRecords.reduce((total, row) => total + row.intensity, 0) / currentMonthRecords.length
    : null;
  const commonEmotion = useMemo(() => {
    const counts = new Map<string, number>();
    for (const record of currentMonthRecords) counts.set(record.emotionId, (counts.get(record.emotionId) ?? 0) + 1);
    const highest = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    return highest ? byId.get(highest[0])?.name ?? null : null;
  }, [currentMonthRecords, byId]);
  const summaryBars = useMemo(() => [...currentMonthRecords].reverse().slice(-5), [currentMonthRecords]);
  const week = useMemo(() => {
    const first = startOfWeek(selectedDate);
    return Array.from({ length: 7 }, (_, index) => addDays(first, index));
  }, [selectedDate]);
  const calendarDates = useMemo(() => monthCells(selectedDate), [selectedDate]);
  const dayRecords = recordsByDate.get(dateKey(selectedDate)) ?? [];
  const daysWithRecords = useMemo(() => {
    const list: DayGroup[] = [];
    for (const [key, items] of recordsByDate) {
      const first = items[0];
      const day = first ? dateFromRecord(first.occurredAt) : null;
      if (day) list.push({ key, date: day, items });
    }
    return list;
  }, [recordsByDate]);

  function pickDate(date: Date) {
    setSelectedDate(localDay(date));
    setShowAll(false);
  }
  function stepPeriod(amount: number) {
    pickDate(expandedMonth ? shiftMonth(selectedDate, amount) : addDays(selectedDate, amount * 7));
  }
  function selectFilter(next: FilterMode) {
    setFilter(next);
    if (next === "EMOTION" && !emotionFilterId && emotions[0]) setEmotionFilterId(emotions[0].id);
  }
  function clearFilters() { setFilter("ALL"); setEmotionFilterId(null); }
  function openRecord(record: EmotionalRecord) {
    router.push({ pathname: "/record/[id]/edit", params: { id: record.id } });
  }
  function confirmRemove(record: EmotionalRecord) {
    Alert.alert("Excluir registro?", "Este registro será removido do seu histórico.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Excluir", style: "destructive", onPress: () => void removeRecord(record) },
    ]);
  }
  function showRecordActions(record: EmotionalRecord) {
    if (busy === record.id) return;
    Alert.alert("Ações do registro", "Escolha o que deseja fazer com este registro.", [
      { text: "Editar registro", onPress: () => openRecord(record) },
      ...(tcc && tccAssignment
        ? [{ text: "Trabalhar com este registro", onPress: () => void startFromRecord(record.id) }]
        : []),
      { text: "Excluir registro", style: "destructive" as const, onPress: () => confirmRemove(record) },
      { text: "Cancelar", style: "cancel" as const },
    ]);
  }
  async function removeRecord(record: EmotionalRecord) {
    setBusy(record.id);
    setError("");
    try {
      await api<void>(`/emotional-records/${record.id}?expectedVersion=${record.version}&operationId=${uuidV7()}`, { method: "DELETE" });
      setRecords((current) => current.filter((row) => row.id !== record.id));
    } catch { setError("Não foi possível excluir o registro. Tente novamente."); }
    finally { setBusy(""); }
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
    } catch { setError("Não foi possível iniciar a atividade a partir deste registro."); }
    finally { setBusy(""); }
  }

  const renderedGroups = showAll ? daysWithRecords : [{ key: dateKey(selectedDate), date: selectedDate, items: dayRecords }];
  const anyEntries = showAll ? visibleRecords.length > 0 : dayRecords.length > 0;
  const labelForCount = showAll ? `${visibleRecords.length} ${visibleRecords.length === 1 ? "registro" : "registros"}` : countLabel(dayRecords.length);

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.page, isCompact && styles.pageCompact]}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={palette.strong} colors={[palette.strong]} onRefresh={() => { setRefreshing(true); void load(); }} />}
      >
        <View style={styles.identity}>
          <View style={styles.identityLogo}>
            {space ? <ProfessionalSpaceMark size={61} /> : (
              <View style={[styles.identityFallback, { backgroundColor: palette.soft }]}>
                <Ionicons name="leaf-outline" size={30} color={palette.strong} />
              </View>
            )}
          </View>
          <View style={styles.identityCopy}>
            <Text style={[styles.identityEyebrow, { color: palette.strong }]}>SEU ESPAÇO COM</Text>
            <Text numberOfLines={2} style={[styles.professionalName, isCompact && styles.professionalNameCompact]}>{space?.professionalName || "Acolira"}</Text>
            <Text numberOfLines={1} style={styles.spaceName}>{space?.spaceName ?? "Seu acompanhamento emocional"}</Text>
          </View>
          <View style={styles.poweredBy}><Text style={styles.poweredHint}>por</Text><Text style={[styles.poweredName, { color: palette.strong }]}>acolira</Text></View>
        </View>

        <View style={styles.heading}>
          <View style={{ flex: 1 }}>
            <Text accessibilityRole="header" style={[styles.headingTitle, isCompact && styles.headingTitleCompact]}>Histórico emocional</Text>
            <Text style={styles.headingSubtitle}>Um olhar sobre como você tem se sentido.</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Ir para a data atual" onPress={() => pickDate(new Date())}
            style={({ pressed }) => [styles.todayIcon, { backgroundColor: palette.soft }, pressed && styles.pressed]}>
            <Ionicons name="time-outline" size={23} color={palette.strong} />
          </Pressable>
        </View>

        {error ? <View style={styles.errorBox}><ErrorText message={error} /><TextButton accentColor={palette.strong} onPress={() => void load()}>Tentar novamente</TextButton></View> : null}

        {loading ? <HistorySkeleton /> : (
          <>
            <View style={[styles.monthSummary, { backgroundColor: palette.faint, borderColor: palette.border }] }>
              <View style={styles.summaryCopy}>
                <Text style={[styles.summaryEyebrow, { color: palette.strong }]}>SEU MÊS EM REGISTROS</Text>
                <Text style={[styles.summaryCount, { color: colors.text }]}>{currentMonthRecords.length} {currentMonthRecords.length === 1 ? "momento registrado" : "momentos registrados"}</Text>
                {commonEmotion ? <Text numberOfLines={1} style={styles.summaryMeta}>Mais frequente: {commonEmotion}</Text> : null}
              </View>
              <View style={styles.summaryRight}>
                <View style={styles.summaryBars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  {summaryBars.map((item) => {
                    const look = emotionLook(byId.get(item.emotionId)?.code ?? "");
                    return <View key={item.id} style={[styles.summaryBar, { height: 10 + item.intensity * 4, backgroundColor: look.foreground }]} />;
                  })}
                </View>
                <Text style={styles.summaryMean}>{average === null ? "—" : `média ${average.toFixed(1).replace(".", ",")} / 5`}</Text>
              </View>
            </View>

            <View style={styles.calendarHeader}>
              <Text style={[styles.calendarMonth, isCompact && styles.calendarMonthCompact]}>{monthLabel(selectedDate)}</Text>
              <View style={styles.calendarTools}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: expandedMonth }}
                  onPress={() => setExpandedMonth((current) => !current)} hitSlop={8}>
                  <Text style={[styles.calendarAction, { color: palette.strong }]}>{expandedMonth ? "Ver semana" : "Ver mês"}</Text>
                </Pressable>
                <NavArrow name="chevron-back" accent={palette.strong} border={palette.border} onPress={() => stepPeriod(-1)} description={expandedMonth ? "Mês anterior" : "Semana anterior"} />
                <NavArrow name="chevron-forward" accent={palette.strong} border={palette.border} onPress={() => stepPeriod(1)} description={expandedMonth ? "Próximo mês" : "Próxima semana"} />
              </View>
            </View>

            {expandedMonth ? (
              <View style={styles.monthGrid}>
                <View style={styles.monthWeekdays}>{weekdayLabels.map((name) => <Text key={name} style={styles.gridWeekday}>{name}</Text>)}</View>
                <View style={styles.monthRows}>
                  {calendarDates.map((date) => (
                    <View key={dateKey(date)} style={styles.gridCell}>
                      <Pressable accessibilityRole="button"
                        accessibilityState={{ selected: dateKey(date) === dateKey(selectedDate) }}
                        accessibilityLabel={`${fullDateLabel(date)}, ${countLabel((recordsByDate.get(dateKey(date)) ?? []).length)}`}
                        onPress={() => pickDate(date)} style={styles.gridPressable}>
                        <DayButton date={date} selected={dateKey(date) === dateKey(selectedDate)}
                          faded={date.getMonth() !== selectedDate.getMonth()}
                          rows={recordsByDate.get(dateKey(date)) ?? []} byId={byId} accent={palette.strong} compact />
                      </Pressable>
                    </View>
                  ))}
                </View>
              </View>
            ) : (
              <View style={styles.weekStrip}>
                {week.map((date) => <DayButton key={dateKey(date)} date={date} selected={dateKey(date) === dateKey(selectedDate)}
                  rows={recordsByDate.get(dateKey(date)) ?? []} byId={byId} accent={palette.strong} onPress={() => pickDate(date)} />)}
              </View>
            )}


            <View style={styles.sectionDivider} />
            <View style={styles.dayHeading}>
              <Text style={styles.sectionHeading}>{showAll ? "Todos os registros" : "Registros do dia"}</Text>
              <View style={styles.dayActions}>
                <Pressable accessibilityRole="button" hitSlop={9} onPress={() => setShowFilters((current) => !current)}
                  style={[styles.filterIcon, { backgroundColor: showFilters ? palette.soft : "transparent" }]}>
                  <Ionicons name="options-outline" size={17} color={palette.strong} />
                </Pressable>
                <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setShowAll((current) => !current)}>
                  <Text style={[styles.viewAll, { color: palette.strong }]}>{showAll ? "Ver dia" : "Ver todos"} ↗</Text>
                </Pressable>
              </View>
            </View>
            <Text style={styles.dayDate}>{showAll ? labelForCount : `${fullDateLabel(selectedDate)} · ${labelForCount}`}</Text>

            {showFilters ? (
              <View style={[styles.filtersBox, { borderColor: palette.border }]}>
                <View style={styles.filterTitleRow}><Text style={styles.filterHeading}>Filtrar registros</Text><Pressable onPress={() => setShowFilters(false)} accessibilityRole="button" accessibilityLabel="Fechar filtros"><Ionicons name="close" size={19} color={palette.strong} /></Pressable></View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChips} accessibilityRole="tablist">
                  <FilterChip label="Todos" selected={filter === "ALL"} palette={palette} onPress={() => selectFilter("ALL")} />
                  <FilterChip label="7 dias" selected={filter === 7} palette={palette} onPress={() => selectFilter(7)} />
                  <FilterChip label="30 dias" selected={filter === 30} palette={palette} onPress={() => selectFilter(30)} />
                  <FilterChip label="Por emoção" selected={filter === "EMOTION"} palette={palette} onPress={() => selectFilter("EMOTION")} />
                </ScrollView>
                {filter === "EMOTION" && <View style={styles.emotionChips}>
                  {emotions.map((emotion) => <FilterChip key={emotion.id} label={emotion.name} selected={emotionFilterId === emotion.id} palette={palette} small onPress={() => setEmotionFilterId(emotion.id)} />)}
                </View>}
              </View>
            ) : null}


            {anyEntries ? (
              <>
                {!showAll && <View style={styles.dayHint}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={styles.dayHintTitle}>{dayRecords.length === 1 ? "Um momento registrado" : `${dayRecords.length} momentos registrados`}</Text>
                    <Text style={styles.dayHintSubtitle}>Toque em um registro para ver os detalhes.</Text>
                  </View>
                  <View style={styles.moodMarks}>{dayRecords.slice(0, 3).map((record) => {
                    const look = emotionLook(byId.get(record.emotionId)?.code ?? "");
                    return <View key={record.id} style={[styles.moodMark, { backgroundColor: look.foreground }]} />;
                  })}</View>
                </View>}
                {renderedGroups.map((group) => <View key={group.key} style={styles.recordsGroup}>
                  {showAll && <Text style={[styles.allGroupDate, { color: palette.strong }]}>{fullDateLabel(group.date)}</Text>}
                  {group.items.map((record) => <EditorialRecord
                    key={record.id}
                    record={record}
                    emotion={byId.get(record.emotionId)}
                    variantName={record.emotionVariantId ? variants.get(record.emotionVariantId) : undefined}
                    accent={palette.strong}
                    soft={palette.faint}
                    busy={busy === record.id}
                    onPress={() => openRecord(record)}
                    onMore={() => showRecordActions(record)}
                  />)}
                </View>)}
                {!showAll && <View style={[styles.reflection, { backgroundColor: palette.faint }]}>
                  <Ionicons name="sparkles-outline" size={18} color={palette.strong} />
                  <Text style={styles.reflectionText}>Seu histórico ajuda a perceber mudanças ao longo do tempo, sem classificar dias como bons ou ruins.</Text>
                </View>}
              </>
            ) : (
              <View style={styles.emptyWrap}>
                <Ionicons name="calendar-outline" size={29} color={palette.strong} />
                <Text style={styles.emptyTitle}>{records.length === 0 ? "Seu histórico começa aqui" : "Nenhum registro para este dia"}</Text>
                <Text style={styles.emptyDescription}>{records.length === 0 ? "Faça um check-in emocional para começar a acompanhar seus momentos." : "Escolha outra data ou consulte todos os seus registros."}</Text>
                <Pressable accessibilityRole="button" onPress={() => {
                  if (!records.length) router.push("/(patient)/record/new");
                  else if (!visibleRecords.length) { clearFilters(); setShowAll(true); }
                  else setShowAll(true);
                }} style={[styles.emptyCta, { backgroundColor: palette.strong }]}>
                  <Text style={styles.emptyCtaText}>{records.length === 0 ? "Registrar emoção" : "Ver registros"}</Text>
                </Pressable>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function DayButton({ date, selected, faded = false, rows, byId, accent, onPress, compact = false }: {
  date: Date; selected: boolean; faded?: boolean; rows: EmotionalRecord[];
  byId: Map<string, Emotion>; accent: string; onPress?(): void; compact?: boolean;
}) {
  const index = (date.getDay() + 6) % 7;
  const content = (
    <View style={[styles.weekDay, compact && styles.gridDay, selected && { backgroundColor: accent }, faded && styles.outsideMonth]}>
      {!compact && <Text style={[styles.weekdayLabel, selected && styles.selectedWhite]}>{weekdayLabels[index]}</Text>}
      <Text style={[styles.weekNumber, compact && styles.gridNumber, selected && styles.selectedWhite]}>{date.getDate()}</Text>
      <View style={styles.dots}>{rows.slice(0, 3).map((item) => {
        const look = emotionLook(byId.get(item.emotionId)?.code ?? "");
        return <View key={item.id} style={[styles.dot, { backgroundColor: look.foreground, borderColor: selected ? "#FFFFFF" : "transparent" }, selected && styles.selectedDot]} />;
      })}</View>
    </View>
  );
  if (compact) return content;
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }}
    accessibilityLabel={`${fullDateLabel(date)}, ${countLabel(rows.length)}`}
    onPress={onPress} style={styles.dayPressable}>{content}</Pressable>;
}

function NavArrow({ name, description, accent, border, onPress }: { name: IconName; description: string; accent: string; border: string; onPress(): void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={description} onPress={onPress} style={({ pressed }) => [styles.navArrow, { borderColor: border }, pressed && styles.pressed]}>
    <Ionicons name={name} size={18} color={accent} />
  </Pressable>;
}

function FilterChip({ label, selected, palette, small = false, onPress }: {
  label: string; selected: boolean; palette: { strong: string; border: string; faint: string }; small?: boolean; onPress(): void;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress}
    style={({ pressed }) => [styles.filterChip, small && styles.filterChipSmall, { borderColor: selected ? palette.strong : palette.border, backgroundColor: selected ? palette.strong : "#FFFFFF" }, pressed && styles.pressed]}>
    <Text style={[styles.filterChipText, { color: selected ? "#FFFFFF" : colors.textMuted }]}>{label}</Text>
  </Pressable>;
}

function EditorialRecord({ record, emotion, variantName, accent, soft, busy, onPress, onMore }: {
  record: EmotionalRecord; emotion?: Emotion; variantName?: string;
  accent: string; soft: string; busy: boolean; onPress(): void; onMore(): void;
}) {
  const look = emotionLook(emotion?.code ?? emotion?.name ?? "");
  const strength = intensityLabel(record.intensity);
  const tags = (record.contextTags ?? []).map((item) => contextLabels[item] ?? item);
  return <View style={styles.recordRow}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${emotion?.name ?? "Emoção registrada"}, intensidade ${record.intensity} de 5, ${formatRecordTime(record.occurredAt)}`}
    accessibilityHint="Abre detalhes do registro" onPress={onPress}
    disabled={busy} style={({ pressed }) => [styles.recordMain, pressed && styles.pressed]}>
    <View style={[styles.emotionIcon, { backgroundColor: look.background }]}>
      <EmotionFace code={emotion?.code ?? emotion?.name ?? ""} size={26} color={look.foreground} />
    </View>
    <View style={styles.recordInfo}>
      <Text numberOfLines={1} style={styles.recordEmotion}>{emotion?.name ?? "Emoção registrada"}</Text>
      {variantName ? <Text numberOfLines={1} style={styles.recordVariant}>{variantName}</Text> : null}
      <View style={styles.intensityRow}>
        <Text style={styles.intensityText}>{record.intensity}/5 · {strength}</Text>
        <View style={styles.intensityBars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {Array.from({ length: 5 }, (_, i) => <View key={i} style={[styles.intensityBar, { backgroundColor: i < record.intensity ? accent : "#DDE4E0" }]} />)}
        </View>
      </View>
      {tags.length ? <View style={styles.recordTags}>{tags.map((name, i) => <Text key={`${name}-${i}`} style={[styles.recordTag, { backgroundColor: soft, color: accent }]}>{name}</Text>)}</View> : null}
      {record.context?.trim() ? <View style={styles.commentRow}><Ionicons name="chatbubble-ellipses-outline" size={13} color={colors.textMuted} /><Text style={styles.commentText}>Com comentário</Text></View> : null}
    </View>
    </Pressable>
    <View style={styles.recordRight}>
      <Text style={styles.recordTime}>{formatRecordTime(record.occurredAt)}</Text>
      <View style={styles.rowActions}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Mais ações para ${emotion?.name ?? "este registro"}`} onPress={onMore} disabled={busy} hitSlop={10}
          style={({ pressed }) => [styles.moreButton, pressed && { backgroundColor: soft }]}>
          <Ionicons name="ellipsis-horizontal" size={20} color={colors.textMuted} />
        </Pressable>
        <Ionicons name="chevron-forward" size={17} color={colors.textSubtle} />
      </View>
    </View>
  </View>;
}

function HistorySkeleton() {
  return <View style={styles.skeleton}><Skeleton height={96} /><Skeleton height={80} /><Skeleton height={74} /><Skeleton height={92} /><Skeleton height={92} /></View>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  page: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 38 },
  pageCompact: { paddingHorizontal: 15 },
  identity: { flexDirection: "row", alignItems: "center", gap: 12, paddingBottom: 17, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  identityLogo: { flexShrink: 0 },
  identityFallback: { width: 61, height: 61, borderRadius: 31, alignItems: "center", justifyContent: "center" },
  identityCopy: { flex: 1, minWidth: 0, gap: 2 },
  identityEyebrow: { fontSize: 9.5, fontWeight: "800", letterSpacing: 1.7 },
  professionalName: { fontFamily: serif, fontSize: 21, fontWeight: "700", lineHeight: 24, color: colors.text },
  professionalNameCompact: { fontSize: 18, lineHeight: 22 },
  spaceName: { fontSize: 11.5, lineHeight: 16, color: colors.textMuted },
  poweredBy: { width: 47, alignItems: "flex-end", gap: 1, alignSelf: "center" },
  poweredHint: { color: colors.textSubtle, fontSize: 10 },
  poweredName: { fontSize: 11.5, fontWeight: "800", letterSpacing: -0.3 },
  heading: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 23 },
  headingTitle: { color: colors.text, fontFamily: serif, fontSize: 32, lineHeight: 39, letterSpacing: -1.3 },
  headingTitleCompact: { fontSize: 28, lineHeight: 34 },
  headingSubtitle: { color: colors.textMuted, fontSize: 13.5, lineHeight: 19, marginTop: 5 },
  todayIcon: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center", alignSelf: "flex-start" },
  pressed: { opacity: .7 },
  errorBox: { marginTop: 12, gap: 5 },
  monthSummary: { marginTop: 23, borderWidth: 1, borderRadius: 19, padding: 16, flexDirection: "row", alignItems: "center", gap: 10, justifyContent: "space-between" },
  summaryCopy: { flex: 1, minWidth: 0, gap: 3 },
  summaryEyebrow: { fontSize: 10, letterSpacing: .6, fontWeight: "800" },
  summaryCount: { fontSize: 17, lineHeight: 22, fontWeight: "800" },
  summaryMeta: { fontSize: 11, lineHeight: 15, color: colors.textMuted },
  summaryRight: { flexShrink: 0, alignItems: "flex-end", gap: 4 },
  summaryBars: { height: 31, flexDirection: "row", alignItems: "center", gap: 4 },
  summaryBar: { width: 8, borderRadius: 6 },
  summaryMean: { color: colors.textMuted, fontSize: 11 },
  calendarHeader: { marginTop: 26, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  calendarMonth: { color: colors.text, fontFamily: serif, fontSize: 23, lineHeight: 29, flexShrink: 1 },
  calendarMonthCompact: { fontSize: 20 },
  calendarTools: { flexDirection: "row", alignItems: "center", gap: 7 },
  calendarAction: { fontSize: 12, fontWeight: "700", paddingVertical: 8 },
  navArrow: { borderWidth: 1, width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  weekStrip: { flexDirection: "row", marginTop: 13, justifyContent: "space-between", gap: 2 },
  dayPressable: { flex: 1, minWidth: 0 },
  weekDay: { width: "100%", minHeight: 75, borderRadius: 17, alignItems: "center", paddingTop: 8, paddingBottom: 8, justifyContent: "flex-start" },
  weekdayLabel: { color: colors.textSubtle, fontSize: 10, fontWeight: "800", letterSpacing: .6 },
  weekNumber: { fontFamily: serif, fontSize: 23, lineHeight: 27, marginTop: 5, color: colors.text },
  selectedWhite: { color: "#FFFFFF" },
  dots: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 3, marginTop: 7, minHeight: 6 },
  dot: { width: 6, height: 6, borderRadius: 4, borderWidth: 0 },
  selectedDot: { borderWidth: 1 },
  monthGrid: { marginTop: 12, borderRadius: 17, borderWidth: 1, borderColor: colors.border, backgroundColor: "#FFFFFF", padding: 8 },
  monthWeekdays: { flexDirection: "row", alignItems: "center", justifyContent: "space-around", paddingVertical: 8 },
  gridWeekday: { width: "14.28%", textAlign: "center", fontSize: 10, color: colors.textSubtle, fontWeight: "700" },
  monthRows: { flexDirection: "row", flexWrap: "wrap" },
  gridCell: { width: "14.285%", padding: 1 },
  gridPressable: { minHeight: 52 },
  gridDay: { minHeight: 52, borderRadius: 11, paddingTop: 4 },
  gridNumber: { fontSize: 17, lineHeight: 19, marginTop: 1 },
  outsideMonth: { opacity: .37 },
  filtersBox: { borderWidth: 1, borderRadius: 17, marginTop: 15, padding: 12, backgroundColor: "#FFFFFF", gap: 10 },
  filterTitleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  filterHeading: { fontSize: 14, color: colors.text, fontWeight: "700" },
  filterChips: { flexDirection: "row", gap: 7 },
  emotionChips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  filterChip: { minHeight: 38, borderRadius: 24, borderWidth: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 13 },
  filterChipSmall: { minHeight: 32, paddingHorizontal: 11 },
  filterChipText: { fontSize: 12, fontWeight: "700" },
  sectionDivider: { marginTop: 23, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  dayHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 6, marginTop: 18 },
  sectionHeading: { fontFamily: serif, fontSize: 25, lineHeight: 31, color: colors.text, flexShrink: 1 },
  dayActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  filterIcon: { width: 32, height: 32, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  viewAll: { fontSize: 12, fontWeight: "700", textDecorationLine: "underline" },
  dayDate: { fontSize: 12.5, color: colors.textSubtle, lineHeight: 18, marginTop: 4 },
  dayHint: { flexDirection: "row", alignItems: "center", gap: 12, padding: 13, marginTop: 17, borderWidth: 1, borderColor: colors.border, borderRadius: 16, backgroundColor: "#FFFFFF" },
  dayHintTitle: { fontSize: 13.5, lineHeight: 18, fontWeight: "700", color: colors.text },
  dayHintSubtitle: { fontSize: 11.5, lineHeight: 16, color: colors.textSubtle },
  moodMarks: { flexDirection: "row", gap: 4 },
  moodMark: { width: 19, height: 6, borderRadius: 4 },
  recordsGroup: { marginTop: 6 },
  allGroupDate: { marginTop: 15, marginBottom: 2, fontSize: 13, fontWeight: "800" },
  recordRow: { flexDirection: "row", gap: 12, paddingTop: 17, paddingBottom: 17, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, alignItems: "flex-start" },
  emotionIcon: { width: 51, height: 51, borderRadius: 16, justifyContent: "center", alignItems: "center", flexShrink: 0 },
  recordMain: { flex: 1, minWidth: 0, flexDirection: "row", gap: 12, alignItems: "flex-start" },
  recordInfo: { flex: 1, minWidth: 0, gap: 3 },
  recordEmotion: { fontSize: 17, fontWeight: "800", color: colors.text, lineHeight: 22 },
  recordVariant: { fontSize: 12.5, lineHeight: 18, color: colors.textMuted },
  intensityRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6, flexWrap: "wrap" },
  intensityText: { color: colors.text, fontSize: 12, fontWeight: "700" },
  intensityBars: { flexDirection: "row", gap: 3 },
  intensityBar: { width: 15, height: 5, borderRadius: 3 },
  recordTags: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  recordTag: { overflow: "hidden", fontSize: 11, paddingVertical: 5, paddingHorizontal: 9, borderRadius: 10 },
  commentRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  commentText: { color: colors.textMuted, fontSize: 11 },
  recordRight: { minWidth: 50, alignItems: "flex-end", justifyContent: "space-between", alignSelf: "stretch" },
  recordTime: { fontSize: 12, color: colors.textSubtle, marginTop: 3 },
  rowActions: { flexDirection: "row", gap: 2, alignItems: "center" },
  moreButton: { width: 36, height: 35, borderRadius: 14, justifyContent: "center", alignItems: "center" },
  reflection: { marginTop: 18, padding: 14, borderRadius: 16, flexDirection: "row", alignItems: "flex-start", gap: 10 },
  reflectionText: { fontSize: 12.5, lineHeight: 18, color: colors.textMuted, flex: 1 },
  emptyWrap: { alignItems: "center", gap: 12, paddingVertical: 44, paddingHorizontal: 25 },
  emptyTitle: { fontSize: 18, fontWeight: "800", textAlign: "center", color: colors.text },
  emptyDescription: { textAlign: "center", color: colors.textMuted, fontSize: 13, lineHeight: 20 },
  emptyCta: { minHeight: 42, justifyContent: "center", paddingHorizontal: 18, borderRadius: 14, marginTop: 8 },
  emptyCtaText: { fontSize: 13, color: "#FFFFFF", fontWeight: "800" },
  skeleton: { gap: 17, marginTop: 20 },
});
