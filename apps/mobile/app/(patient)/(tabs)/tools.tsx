import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo, ActivityIndicator, Alert, Animated, AppState, Modal, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/lib/api";
import { idempotencyKey } from "@/lib/id";
import { formatAnswer, fieldLabel } from "@/lib/tool-runtime";
import type { ToolArtifact, ToolAssignment, ToolCatalogItem, ToolSession, ToolSessionSummary } from "@/lib/types";
import { ErrorText, Loading, Screen, TextButton } from "@/components/ui";
import { PatientGoalsPanel } from "@/components/patient-goals-panel";
import { LibraryToolIcon } from "@/components/library-tool-icon";
import { PatientSpaceBar } from "@/components/professional-space-brand";
import { colors, radius } from "@/theme/tokens";
import { hapticSelection } from "@/lib/haptics";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import {
  MOBILE_LIBRARY_OBJECTIVES, matchesMobileLibraryObjective, mobileLibraryPrimaryObjective, mobileLibrarySearch,
  type MobileObjective,
} from "@/lib/library-objectives";

type MainTab = "goals" | "library";
type LibraryTab = "self" | "assigned" | "in_progress" | "completed" | "artifacts";
type ToolPreview = { tool: ToolCatalogItem; assignment?: ToolAssignment };

function statusLabel(status: ToolSessionSummary["status"]) {
  if (status === "IN_PROGRESS") return "Em andamento";
  if (status === "COMPLETED") return "Concluída";
  return "Encerrada";
}

function objectiveLabel(code: string) {
  const primary = mobileLibraryPrimaryObjective(code);
  const found = MOBILE_LIBRARY_OBJECTIVES.find((item) => item.id === primary);
  return found?.label || "Ferramenta terapêutica";
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => { if (mounted) setReduced(value); })
      .catch(() => { if (mounted) setReduced(true); });
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => { mounted = false; sub.remove(); };
  }, []);
  return reduced;
}

/** Small entrance animations, never a looping or progress/clinical score animation. */
function useSoftEntrance(key: string, reduced: boolean) {
  const opacity = useRef(new Animated.Value(1)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    opacity.stopAnimation();
    translateY.stopAnimation();
    if (reduced) {
      opacity.setValue(1);
      translateY.setValue(0);
      return;
    }
    opacity.setValue(0);
    translateY.setValue(7);
    const animation = Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 230, useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [key, reduced, opacity, translateY]);
  return { opacity, transform: [{ translateY }] };
}

function Heading({ title, subtitle, count }: { title: string; subtitle: string; count?: number }) {
  return (
    <View style={styles.sectionHeader}>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Text style={styles.sectionDescription}>{subtitle}</Text>
      </View>
      {typeof count === "number" ? <Text style={styles.count}>{count}</Text> : null}
    </View>
  );
}

export default function ToolsScreen() {
  const router = useRouter();
  const { palette } = useProfessionalSpace();
  const reduced = useReducedMotion();
  const [mainTab, setMainTab] = useState<MainTab>("goals");
  const [libraryTab, setLibraryTab] = useState<LibraryTab>("self");
  const [objective, setObjective] = useState<MobileObjective>("todas");
  const [search, setSearch] = useState("");
  const [preview, setPreview] = useState<ToolPreview | null>(null);
  const [selfGuided, setSelfGuided] = useState<ToolCatalogItem[]>([]);
  const [therapeutic, setTherapeutic] = useState<ToolCatalogItem[]>([]);
  const [assignments, setAssignments] = useState<ToolAssignment[]>([]);
  const [artifacts, setArtifacts] = useState<ToolArtifact[]>([]);
  const [artifactLoading, setArtifactLoading] = useState(false);
  const [artifactRevision, setArtifactRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const serial = useRef(0);
  const active = useRef(false);
  const operation = useRef(false);
  const entrance = useSoftEntrance(`${mainTab}:${libraryTab}:${objective}`, reduced);

  const load = useCallback(async () => {
    const request = ++serial.current;
    setLoading(true);
    setError("");
    setSelfGuided([]); setTherapeutic([]); setAssignments([]);
    try {
      const [self, assigned] = await Promise.all([
        api<ToolCatalogItem[]>("/tools/self-guided"),
        api<ToolAssignment[]>("/me/tool-assignments?limit=100&offset=0"),
      ]);
      const availableAssignments = assigned.some((row) => row.status === "ACTIVE");
      const clinicianTools = availableAssignments
        ? await api<ToolCatalogItem[]>("/therapeutic-tools").catch(() => [] as ToolCatalogItem[])
        : [];
      if (!active.current || serial.current !== request) return;
      setSelfGuided(self); setTherapeutic(clinicianTools); setAssignments(assigned);
    } catch {
      if (active.current && serial.current === request) {
        setError("Não foi possível carregar a biblioteca. Tente novamente.");
      }
    } finally {
      if (active.current && serial.current === request) setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    active.current = true;
    // Only fetch therapeutic library material while this area is actually visible.
    if (mainTab === "library") void load();
    else setLoading(false);
    return () => {
      active.current = false;
      serial.current++;
      setSelfGuided([]); setTherapeutic([]); setAssignments([]);
      setArtifacts([]); setSearch(""); setPreview(null);
      setBusy(""); setError("");
    };
  }, [load, mainTab]));

  // Cartões podem conter respostas sensíveis: carregar somente quando a aba estiver aberta.
  useFocusEffect(useCallback(() => {
    if (mainTab !== "library" || libraryTab !== "artifacts") return;
    let cancelled = false;
    setArtifactLoading(true);
    setArtifacts([]);
    void api<ToolArtifact[]>("/me/tool-artifacts?limit=100&offset=0")
      .then((items) => { if (!cancelled) setArtifacts(items); })
      .catch(() => { if (!cancelled) setError("Não foi possível carregar os cartões. Tente novamente."); })
      .finally(() => { if (!cancelled) setArtifactLoading(false); });
    return () => { cancelled = true; setArtifacts([]); setArtifactLoading(false); };
  }, [mainTab, libraryTab, artifactRevision]));

  useEffect(() => {
    // Hide an open tool preview when the app leaves the foreground.
    // No private search queries are retained while the app is inactive.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") { setPreview(null); setSearch(""); setArtifacts([]); }
      else if (mainTab === "library" && libraryTab === "artifacts") setArtifactRevision((value) => value + 1);
    });
    return () => subscription.remove();
  }, [mainTab, libraryTab]);

  const toolByVersion = useMemo(
    () => new Map([...selfGuided, ...therapeutic].map((tool) => [tool.toolVersionId, tool])),
    [selfGuided, therapeutic],
  );
  const activeAssignments = useMemo(() => assignments.filter((item) => item.status === "ACTIVE"), [assignments]);
  const needle = mobileLibrarySearch(search);
  const visibleTool = useCallback((tool: ToolCatalogItem) => {
    const definition = tool.definition;
    if (!matchesMobileLibraryObjective(definition.code, objective)) return false;
    return !needle || mobileLibrarySearch([
      definition.name, definition.description, ...definition.approaches,
      ...definition.goals, ...definition.topics, objectiveLabel(definition.code),
    ].join(" ")).includes(needle);
  }, [needle, objective]);
  const filteredAssignments = useMemo(
    () => activeAssignments.filter((assignment) => {
      const tool = toolByVersion.get(assignment.toolVersionId);
      if (tool) return visibleTool(tool);
      return matchesMobileLibraryObjective(assignment.toolCode, objective) && (!needle || mobileLibrarySearch(assignment.toolName).includes(needle));
    }), [activeAssignments, toolByVersion, visibleTool, needle, objective],
  );
  const filteredSelf = useMemo(() => selfGuided.filter(visibleTool), [selfGuided, visibleTool]);
  const resultCount = libraryTab === "self" ? filteredSelf.length : filteredAssignments.length;

  async function start(toolVersionId: string, assignmentId?: string, extra?: { artifactVersionId?: string; replaceArtifactId?: string }) {
    if (operation.current) return;
    operation.current = true;
    setBusy(toolVersionId);
    setError("");
    try {
      const session = await api<ToolSession>("/tool-sessions", {
        method: "POST",
        headers: { "idempotency-key": idempotencyKey() },
        body: JSON.stringify({ toolVersionId, assignmentId: assignmentId ?? null, ...(extra ?? {}) }),
      });
      setPreview(null);
      router.push({ pathname: "/tools/session/[id]", params: { id: session.id } });
    } catch {
      setError("Não foi possível iniciar a atividade. Tente novamente.");
      Alert.alert("Atividade indisponível", "Não foi possível iniciar agora. Confira sua conexão e tente novamente.");
    } finally {
      operation.current = false;
      setBusy("");
    }
  }

  function archive(artifact: ToolArtifact) {
    Alert.alert("Arquivar cartão?", "O cartão deixará de aparecer entre os ativos, mas o histórico será preservado.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Arquivar", style: "destructive", onPress: () => void (async () => {
        if (operation.current) return;
        operation.current = true; setBusy(artifact.id); setError("");
        try {
          await api(`/tool-artifacts/${artifact.id}/archive`, { method: "POST" });
          setArtifactRevision((value) => value + 1);
        } catch {
          setError("Não foi possível arquivar o cartão. Tente novamente.");
        } finally { operation.current = false; setBusy(""); }
      })() },
    ]);
  }

  function chooseMain(next: MainTab) {
    if (mainTab === next) return;
    hapticSelection(); setPreview(null); setSearch(""); setMainTab(next);
  }
  function chooseLibrary(next: LibraryTab) {
    if (libraryTab === next) return;
    hapticSelection(); setSearch(""); setObjective("todas"); setLibraryTab(next);
  }
  function showTool(tool: ToolCatalogItem, assignment?: ToolAssignment) {
    hapticSelection(); setPreview({ tool, assignment });
  }

  return (
    <Screen>
      <PatientSpaceBar />
      <View style={styles.header}>
        <Text style={[styles.eyebrow, { color: palette.strong }]}>RECURSOS PARA O SEU ACOMPANHAMENTO</Text>
        <Text style={styles.heading} accessibilityRole="header">Ferramentas</Text>
        <Text style={styles.subtitle}>Atividades e metas para apoiar seu acompanhamento entre as sessões.</Text>
      </View>

      <View style={[styles.primaryTabs, { borderColor: palette.border, backgroundColor: palette.faint }]} accessibilityRole="tablist">
        {([
          { id: "goals", label: "Minhas metas", icon: "flag-outline" },
          { id: "library", label: "Biblioteca", icon: "book-outline" },
        ] as const).map((item) => (
          <Pressable key={item.id} accessibilityRole="tab" accessibilityState={{ selected: mainTab === item.id }}
            onPress={() => chooseMain(item.id)} style={[styles.primaryTab, mainTab === item.id && { backgroundColor: palette.strong }]}>
            <Ionicons name={item.icon} size={17} color={mainTab === item.id ? "#FFFFFF" : palette.strong} />
            <Text style={[styles.primaryTabLabel, { color: mainTab === item.id ? "#FFFFFF" : palette.strong }]}>{item.label}</Text>
          </Pressable>
        ))}
      </View>

      <Animated.View style={entrance}>
        {mainTab === "goals" ? (
          <View style={styles.goalsArea}>
            <PatientGoalsPanel />
          </View>
        ) : (
          <View style={styles.libraryArea}>
            <View style={styles.introRow}>
              <View style={[styles.introIcon, { backgroundColor: palette.soft }]}>
                <Ionicons name="library-outline" size={24} color={palette.strong} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.introTitle}>Biblioteca terapêutica</Text>
                <Text style={styles.introSubtitle}>Explore atividades disponíveis para o seu momento.</Text>
              </View>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always"
              contentContainerStyle={styles.secondaryTabs} accessibilityLabel="Áreas da biblioteca terapêutica">
              {([
                { id: "self", label: "Autorregulação", icon: "leaf-outline" },
                { id: "assigned", label: "Indicadas", icon: "person-outline" },
                { id: "in_progress", label: "Em andamento", icon: "time-outline" },
                { id: "completed", label: "Concluídas", icon: "checkmark-circle-outline" },
                { id: "artifacts", label: "Cartões", icon: "albums-outline" },
              ] as const).map((item) => {
                const selected = libraryTab === item.id;
                return (
                  <Pressable key={item.id} accessibilityRole="tab" accessibilityState={{ selected }}
                    style={[styles.secondaryChip, { borderColor: selected ? palette.strong : palette.border,
                      backgroundColor: selected ? palette.soft : colors.surface }]}
                    onPress={() => chooseLibrary(item.id)}>
                    <Ionicons name={item.icon} size={15} color={selected ? palette.strong : colors.textMuted} />
                    <Text style={[styles.secondaryLabel, { color: selected ? palette.strong : colors.textMuted }]}>{item.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {libraryTab === "self" || libraryTab === "assigned" ? (
              <View style={styles.toolbar}>
                <View style={[styles.searchBox, { borderColor: palette.border }]}>
                  <Ionicons name="search-outline" size={20} color={colors.textMuted} />
                  <TextInput value={search} onChangeText={setSearch} placeholder="Buscar ferramentas ou objetivos"
                    placeholderTextColor={colors.textSubtle} autoCorrect={false} maxLength={100}
                    accessibilityLabel="Buscar na biblioteca terapêutica" style={styles.searchInput} />
                  {search ? <Pressable accessibilityRole="button" accessibilityLabel="Limpar busca" onPress={() => setSearch("")}
                    hitSlop={10}><Ionicons name="close-circle" size={19} color={colors.textMuted} /></Pressable> : null}
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always"
                  contentContainerStyle={styles.filters} accessibilityLabel="Filtrar ferramentas por objetivo">
                  {([{ id: "todas", label: "Todas" }, ...MOBILE_LIBRARY_OBJECTIVES] as const).map((item) => {
                    const selected = objective === item.id;
                    return (
                      <Pressable accessibilityRole="button" accessibilityState={{ selected }} key={item.id}
                        onPress={() => { hapticSelection(); setObjective(item.id); }}
                        style={[styles.filter, { borderColor: selected ? palette.strong : palette.border, backgroundColor: selected ? palette.strong : colors.surface }]}>
                        <Text style={[styles.filterText, { color: selected ? "#FFFFFF" : colors.text }]}>{item.label}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}

            {error ? <View style={styles.errorBlock}><ErrorText message={error} /><Pressable accessibilityRole="button" onPress={() => void load()}><Text style={[styles.retry, { color: palette.strong }]}>Tentar novamente</Text></Pressable></View> : null}
            {loading ? <Loading /> : null}

            {!loading && (libraryTab === "self" || libraryTab === "assigned") ? (
              <View style={styles.sections}>
                <Text style={styles.resultCount}>{resultCount} {resultCount === 1 ? "atividade encontrada" : "atividades encontradas"}</Text>
                {libraryTab === "assigned" ? (
                  <View style={styles.section}>
                    <Heading title="Indicadas pela psicóloga" subtitle="Atividades propostas no seu acompanhamento" count={filteredAssignments.length} />
                    {filteredAssignments.map((assignment) => {
                      const tool = toolByVersion.get(assignment.toolVersionId);
                      if (tool) return (
                        <ToolCard key={assignment.id} title={assignment.toolName || tool.definition.name}
                          description={assignment.customInstruction || tool.definition.description} code={tool.definition.code}
                          objective={objectiveLabel(tool.definition.code)} time={tool.definition.estimatedDuration}
                          palette={palette} reduced={reduced} onPress={() => showTool(tool, assignment)} />
                      );
                      return (
                        <ToolCard key={assignment.id} title={assignment.toolName || "Atividade indicada"}
                          description="Indicada pela sua psicóloga" code={assignment.toolCode}
                          objective={objectiveLabel(assignment.toolCode)} palette={palette} reduced={reduced}
                          onPress={() => { hapticSelection(); void start(assignment.toolVersionId, assignment.id); }} />
                      );
                    })}
                  </View>
                ) : (
                  <View style={styles.section}>
                    <Heading title="Autorregulação" subtitle="Recursos autoguiados para utilizar quando desejar" count={filteredSelf.length} />
                    {filteredSelf.map((tool) => (
                      <ToolCard key={tool.id} title={tool.definition.name} description={tool.definition.description}
                        code={tool.definition.code} objective={objectiveLabel(tool.definition.code)} time={tool.definition.estimatedDuration}
                        palette={palette} reduced={reduced} onPress={() => showTool(tool)} />
                    ))}
                  </View>
                )}
                {resultCount === 0 ? (
                  <View style={[styles.empty, { borderColor: palette.border, backgroundColor: palette.faint }]}>
                    <Ionicons name="search-outline" size={27} color={palette.strong} />
                    <Text style={styles.emptyTitle}>Nenhuma ferramenta encontrada</Text>
                    <Text style={styles.emptyText}>{libraryTab === "assigned" && activeAssignments.length === 0
                      ? "Nenhuma atividade indicada pela psicóloga neste momento."
                      : libraryTab === "self" && selfGuided.length === 0
                        ? "Nenhuma ferramenta autoguiada disponível neste momento."
                        : "Altere o filtro ou a busca para explorar outras opções."}</Text>
                    {(search || objective !== "todas") ? (
                      <Pressable accessibilityRole="button" onPress={() => { setSearch(""); setObjective("todas"); }}>
                        <Text style={[styles.retry, { color: palette.strong }]}>Limpar filtros</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </View>
            ) : null}

            {!loading && (libraryTab === "in_progress" || libraryTab === "completed") ? (
              <ToolSessionHistory kind={libraryTab} palette={palette} reduced={reduced}
                onOpen={(id) => router.push({ pathname: "/tools/session/[id]", params: { id } })} />
            ) : null}

            {!loading && libraryTab === "artifacts" ? (
              artifactLoading ? <Loading /> : (
              <View style={styles.section}>
                <Heading title="Seus cartões" subtitle="Materiais salvos para consulta, sem reabrir atividades concluídas" count={artifacts.length} />
                {artifacts.length ? artifacts.map((artifact) => (
                  <View key={artifact.id} style={[styles.artifact, { borderColor: palette.border }]}>
                    <View style={styles.artifactHeading}>
                      <LibraryToolIcon code={artifact.session.definition.code} color={palette.strong} background={palette.soft} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cardTitle}>{artifact.session.definition.name}</Text>
                        <Text style={styles.cardMeta}>{artifact.status === "ACTIVE" ? "Cartão salvo · somente leitura" : "Arquivado"} · Versão {artifact.version}</Text>
                      </View>
                    </View>
                    {artifact.session.artifactContent ? (
                      <View style={styles.artifactFields}>
                        {Object.entries(artifact.session.artifactContent).map(([key, value]) => (
                          <View key={key} style={styles.artifactField}>
                            <Text style={styles.cardMeta}>{fieldLabel(key)}</Text>
                            <Text style={styles.artifactText}>{formatAnswer(artifact.session.definition.steps.find((step) => step.key === key)?.config.answer || null, value, { ...artifact.session.configuration, ...artifact.session.artifactContent })}</Text>
                          </View>
                        ))}
                      </View>
                    ) : null}
                    {artifact.status === "ACTIVE" ? (
                      <View style={styles.artifactActions}>

                        <TextButton danger disabled={Boolean(busy)} onPress={() => archive(artifact)}>Arquivar</TextButton>
                      </View>
                    ) : null}
                  </View>
                )) : <EmptyLibrary palette={palette} icon="albums-outline" label="Nenhum cartão salvo até agora." />}
              </View>)
            ) : null}
          </View>
        )}
      </Animated.View>

      <Modal visible={Boolean(preview)} transparent animationType={reduced ? "none" : "fade"} onRequestClose={() => setPreview(null)}>
        <SafeAreaView style={styles.modalSafe}>
          <Pressable style={styles.backdrop} accessibilityLabel="Fechar detalhes da ferramenta" accessibilityRole="button" onPress={() => setPreview(null)} />
          <View style={styles.modalSurface}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.modalContent}>
              <View style={styles.modalTop}>
                <Pressable accessibilityRole="button" accessibilityLabel="Voltar para biblioteca" onPress={() => setPreview(null)}
                  style={[styles.backButton, { borderColor: palette.border }]}>
                  <Ionicons name="arrow-back" size={20} color={palette.strong} />
                </Pressable>
                <Text style={[styles.modalOverline, { color: palette.strong }]}>SOBRE A FERRAMENTA</Text>
              </View>
              {preview ? (
                <>
                  <View style={styles.detailIdentity}>
                    <LibraryToolIcon code={preview.tool.definition.code} color={palette.strong} background={palette.soft} size={65} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.modalTitle}>{preview.tool.definition.name}</Text>
                      <View style={[styles.objectiveTag, { backgroundColor: palette.faint, alignSelf: "flex-start" }]}>
                        <Text style={[styles.objectiveText, { color: palette.strong }]}>{objectiveLabel(preview.tool.definition.code)}</Text>
                      </View>
                    </View>
                  </View>
                  <Text style={styles.modalDescription}>{preview.tool.definition.description}</Text>
                  {preview.assignment?.customInstruction ? (
                    <View style={[styles.instruction, { borderColor: palette.border, backgroundColor: palette.faint }]}>
                      <Ionicons name="chatbox-ellipses-outline" size={21} color={palette.strong} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.instructionLabel}>Orientação da sua psicóloga</Text>
                        <Text style={styles.instructionText}>{preview.assignment.customInstruction}</Text>
                      </View>
                    </View>
                  ) : null}
                  <View style={[styles.metaPanel, { borderColor: palette.border }]}>
                    <Ionicons name="time-outline" size={22} color={palette.strong} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardMeta}>Tempo estimado</Text>
                      <Text style={styles.cardTitle}>{preview.tool.definition.estimatedDuration || "Conforme seu ritmo"}</Text>
                    </View>
                    <Ionicons name="list-outline" size={22} color={palette.strong} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardMeta}>Etapas</Text>
                      <Text style={styles.cardTitle}>{preview.tool.definition.steps.length}</Text>
                    </View>
                  </View>
                  {preview.tool.definition.goals.length > 0 ? (
                    <View style={styles.detailsSection}>
                      <Text style={styles.detailsHeading}>Objetivos da ferramenta</Text>
                      {preview.tool.definition.goals.map((item, idx) => (
                        <View key={`${idx}-${item}`} style={styles.goalLine}>
                          <Ionicons name="checkmark-circle-outline" size={19} color={palette.strong} />
                          <Text style={styles.goalLineText}>{item}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                  {preview.tool.definition.steps.length > 0 ? (
                    <View style={styles.detailsSection}>
                      <Text style={styles.detailsHeading}>Como funciona</Text>
                      {preview.tool.definition.steps.map((step, index) => (
                        <View key={step.id} style={styles.stepRow}>
                          <View style={[styles.stepNumber, { backgroundColor: palette.soft }]}>
                            <Text style={[styles.stepNumberText, { color: palette.strong }]}>{index + 1}</Text>
                          </View>
                          <View style={{ flex: 1, gap: 3 }}>
                            <Text style={styles.stepTitle}>{step.title}</Text>
                            <Text style={styles.stepDescription}>{step.description}</Text>
                          </View>
                        </View>
                      ))}
                    </View>
                  ) : null}
                  {preview.tool.definition.rules.requiresGuidance ? (
                    <View style={[styles.ruleNotice, { backgroundColor: palette.faint }]}>
                      <Ionicons name="information-circle-outline" size={21} color={palette.strong} />
                      <Text style={styles.ruleText}>Esta ferramenta exige orientação profissional conforme a configuração do catálogo.</Text>
                    </View>
                  ) : null}
                </>
              ) : null}
            </ScrollView>
            {preview ? (
              <View style={styles.modalFooter}>
                <Pressable accessibilityRole="button" disabled={Boolean(busy)}
                  onPress={() => { hapticSelection(); void start(preview.tool.toolVersionId, preview.assignment?.id); }}
                  style={({ pressed }) => [styles.beginButton, { backgroundColor: palette.strong }, pressed && styles.pressed, Boolean(busy) && styles.disabled]}>
                  {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <><Text style={styles.beginText}>Começar atividade</Text><Ionicons name="arrow-forward" color="#FFFFFF" size={20} /></>}
                </Pressable>
              </View>
            ) : null}
          </View>
        </SafeAreaView>
      </Modal>
    </Screen>
  );
}

type Palette = ReturnType<typeof useProfessionalSpace>["palette"];

/**
 * Páginas sob demanda, sem scroll infinito: o backend aceita limit/offset, mas não
 * filtra por status. Consumimos blocos ordenados e expomos até 10 resultados por
 * página. O botão "Próxima" faz no máximo 3 consultas por toque.
 * Nunca persistimos sessões nem respostas clínicas no dispositivo.
 */
function ToolSessionHistory({ kind, palette, reduced, onOpen }: {
  kind: "in_progress" | "completed"; palette: Palette; reduced: boolean; onOpen(id: string): void;
}) {
  const [closedStatus, setClosedStatus] = useState<"COMPLETED" | "ABANDONED">("COMPLETED");
  const status: ToolSessionSummary["status"] = kind === "in_progress" ? "IN_PROGRESS" : closedStatus;
  const [items, setItems] = useState<ToolSessionSummary[]>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [exhausted, setExhausted] = useState(false);
  const active = useRef(false);
  const busyRef = useRef(false);
  const serial = useRef(0);
  const cursor = useRef({ rows: [] as ToolSessionSummary[], offset: 0, exhausted: false });

  const fetchNext = useCallback(async (filter: ToolSessionSummary["status"], initial = false, target = 10): Promise<boolean> => {
    if (busyRef.current) return false;
    busyRef.current = true;
    const token = ++serial.current;
    setLoading(true);
    setError("");
    let nextRows = initial ? [] as ToolSessionSummary[] : [...cursor.current.rows];
    let nextOffset = initial ? 0 : cursor.current.offset;
    let done = initial ? false : cursor.current.exhausted;
    let rounds = 0;
    try {
      // A ausência de filtro no backend exige examinar as páginas em ordem, sem
      // trazer o histórico inteiro de uma só vez. O offset máximo é 10000.
      while (!done && nextRows.length < target && rounds < 3 && nextOffset < 10000) {
        const page = await api<ToolSessionSummary[]>(`/me/tool-sessions?limit=50&offset=${nextOffset}`);
        if (token !== serial.current || !active.current) return false;
        nextOffset += page.length;
        const existing = new Set(nextRows.map((item) => item.id));
        const matching = page.filter((item) => item.status === filter && !existing.has(item.id));
        nextRows = [...nextRows, ...matching];
        done = page.length < 50 || nextOffset >= 10000;
        rounds++;
      }
      if (token !== serial.current || !active.current) return false;
      cursor.current = { rows: nextRows, offset: nextOffset, exhausted: done };
      setItems(nextRows);
      setExhausted(done);
      return nextRows.length >= target;
    } catch {
      if (token === serial.current && active.current) setError("Não foi possível carregar o histórico. Tente novamente.");
      return false;
    } finally {
      if (token === serial.current) { setLoading(false); busyRef.current = false; }
    }
  }, []);

  useFocusEffect(useCallback(() => {
    active.current = true;
    cursor.current = { rows: [], offset: 0, exhausted: false };
    setItems([]); setPageIndex(0); setExhausted(false);
    setError("");
    void fetchNext(status, true);
    return () => {
      active.current = false;
      serial.current++;
      busyRef.current = false;
      cursor.current = { rows: [], offset: 0, exhausted: false };
      setItems([]); setError("");
    };
  }, [fetchNext, status]));

  // Ao minimizar o aplicativo, descartar os dados e atualizar ao retornar.
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        serial.current++;
        busyRef.current = false;
        cursor.current = { rows: [], offset: 0, exhausted: false };
        setItems([]); setPageIndex(0); setExhausted(false);
        setLoading(false);
      } else if (active.current) {
        void fetchNext(status, true);
      }
    });
    return () => listener.remove();
  }, [fetchNext, status]);

  // A lista mostra no máximo 10 entradas; trocar página substitui os cartões.
  const visible = items.slice(pageIndex * 10, (pageIndex + 1) * 10);
  const hasNext = items.length > (pageIndex + 1) * 10 || !exhausted;
  const goNext = () => {
    const required = (pageIndex + 1) * 10 + 1;
    if (items.length >= required) { setPageIndex((page) => page + 1); return; }
    if (!exhausted) void fetchNext(status, false, required).then((ready) => {
      if (ready) setPageIndex((page) => page + 1);
    });
  };
  const intro = kind === "in_progress"
    ? { title: "Em andamento", subtitle: "Retome suas atividades no seu tempo" }
    : { title: status === "COMPLETED" ? "Concluídas" : "Encerradas", subtitle: "Seu histórico de atividades, organizado em páginas" };
  return (
    <View style={styles.section}>
      <Heading title={intro.title} subtitle={intro.subtitle} />
      {kind === "completed" ? (
        <View style={styles.historyFilters}>
          {(["COMPLETED", "ABANDONED"] as const).map((value) => (
            <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: status === value }}
              onPress={() => { hapticSelection(); setClosedStatus(value); }}
              style={[styles.historyFilter, { borderColor: palette.border, backgroundColor: status === value ? palette.soft : colors.surface }]}>
              <Text style={[styles.historyFilterText, { color: status === value ? palette.strong : colors.textMuted }]}>
                {value === "COMPLETED" ? "Concluídas" : "Encerradas"}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {visible.map((session) => (
        <ToolCard key={session.id} title={session.toolName || "Atividade"}
          description={`${statusLabel(session.status)} · Iniciada em ${new Date(session.startedAt).toLocaleDateString("pt-BR")}`}
          code={session.toolCode} objective={objectiveLabel(session.toolCode)}
          palette={palette} reduced={reduced}
          onPress={() => { hapticSelection(); onOpen(session.id); }} />
      ))}
      {!loading && items.length === 0 && !exhausted && !error ? (
        <Text style={styles.pageInfo}>Nenhum registro nesta parte do histórico. Você pode consultar períodos anteriores.</Text>
      ) : null}
      {!loading && items.length === 0 && exhausted ? (
        <EmptyLibrary palette={palette} icon="calendar-outline"
          label={status === "COMPLETED" ? "Você ainda não concluiu nenhuma atividade." : status === "ABANDONED" ? "Não há atividades encerradas." : "Nenhuma atividade em andamento."} />
      ) : null}
      {error ? <View style={styles.errorBlock}><ErrorText message={error} /></View> : null}
      {loading ? <Loading /> : null}
      {!loading && items.length === 0 && !exhausted && !error ? (
        <Pressable accessibilityRole="button" style={[styles.loadMore, { borderColor: palette.border }]}
          onPress={() => void fetchNext(status, false, 10)}>
          <Text style={[styles.loadMoreText, { color: palette.strong }]}>Buscar em períodos anteriores</Text>
          <Ionicons name="chevron-forward" size={18} color={palette.strong} />
        </Pressable>
      ) : null}
      {(visible.length > 0 || pageIndex > 0) && !loading ? (
        <View style={styles.pagination}>
          <Pressable accessibilityRole="button" accessibilityLabel="Página anterior"
            disabled={pageIndex === 0}
            onPress={() => { hapticSelection(); setPageIndex((page) => Math.max(0, page - 1)); }}
            style={[styles.pageButton, { borderColor: palette.border }, pageIndex === 0 && styles.disabled]}>
            <Ionicons name="chevron-back" size={17} color={palette.strong} />
            <Text style={[styles.pageButtonText, { color: palette.strong }]}>Anterior</Text>
          </Pressable>
          <Text style={styles.pageInfo}>Página {pageIndex + 1}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Próxima página"
            disabled={!hasNext || loading} onPress={() => { hapticSelection(); goNext(); }}
            style={[styles.pageButton, { borderColor: palette.border }, !hasNext && styles.disabled]}>
            <Text style={[styles.pageButtonText, { color: palette.strong }]}>Próxima</Text>
            <Ionicons name="chevron-forward" size={17} color={palette.strong} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function ToolCard({ title, description, code, objective, time, palette, reduced, onPress }: {
  title: string; description: string; code?: string; objective: string; time?: string;
  palette: Palette; reduced: boolean; onPress(): void;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const animatePress = (toValue: number) => {
    if (reduced) return;
    scale.stopAnimation();
    Animated.spring(scale, { toValue, useNativeDriver: true, speed: 28, bounciness: 1 }).start();
  };
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable accessibilityRole="button" onPress={onPress}
        onPressIn={() => animatePress(0.987)} onPressOut={() => animatePress(1)}
        style={({ pressed }) => [styles.card, { borderColor: palette.border }, pressed && reduced && styles.pressed]}>
      <LibraryToolIcon code={code} color={palette.strong} background={palette.soft} size={51} />
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle} numberOfLines={3}>{title}</Text>
        <Text style={styles.cardDescription} numberOfLines={3}>{description}</Text>
        <View style={styles.cardFooter}>
          <View style={[styles.objectiveTag, { backgroundColor: palette.faint }]}>
            <Text style={[styles.objectiveText, { color: palette.strong }]}>{objective}</Text>
          </View>
          {time ? <Text style={styles.cardTime}>{time}</Text> : null}
        </View>
      </View>
      <Ionicons name="chevron-forward" size={19} color={colors.textSubtle} />
      </Pressable>
    </Animated.View>
  );
}

function EmptyLibrary({ palette, icon, label }: { palette: Palette; icon: keyof typeof Ionicons.glyphMap; label: string }) {
  return (
    <View style={[styles.empty, { borderColor: palette.border, backgroundColor: palette.faint }]}>
      <Ionicons name={icon} color={palette.strong} size={25} />
      <Text style={styles.emptyText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingTop: 14, paddingBottom: 6, gap: 7 },
  eyebrow: { fontSize: 10, fontWeight: "800", letterSpacing: 1.4 },
  heading: { fontSize: 31, lineHeight: 38, fontWeight: "800", letterSpacing: -1, color: colors.text },
  subtitle: { fontSize: 14, lineHeight: 21, color: colors.textMuted },
  primaryTabs: { borderRadius: 17, borderWidth: 1, padding: 5, flexDirection: "row", gap: 5, marginTop: 15 },
  primaryTab: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", borderRadius: 13, minHeight: 46, gap: 7, paddingHorizontal: 6 },
  primaryTabLabel: { fontWeight: "700", fontSize: 13 },
  goalsArea: { paddingTop: 22, paddingBottom: 12 },
  libraryArea: { paddingTop: 17, paddingBottom: 18, gap: 15 },
  introRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  introIcon: { width: 48, height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  introTitle: { fontSize: 18, color: colors.text, fontWeight: "800", letterSpacing: -0.45 },
  introSubtitle: { fontSize: 12, color: colors.textMuted, lineHeight: 18, marginTop: 3 },
  secondaryTabs: { flexDirection: "row", gap: 8, paddingVertical: 3, paddingRight: 12 },
  secondaryChip: { flexDirection: "row", alignItems: "center", borderRadius: 16, borderWidth: 1, gap: 6, paddingHorizontal: 13, minHeight: 42 },
  secondaryLabel: { fontSize: 12, fontWeight: "700" },
  toolbar: { gap: 13 },
  searchBox: { backgroundColor: colors.surface, minHeight: 49, borderWidth: 1, borderRadius: 14, alignItems: "center", flexDirection: "row", paddingHorizontal: 14, gap: 10 },
  searchInput: { flex: 1, minWidth: 0, fontSize: 14, color: colors.text, paddingVertical: Platform.OS === "android" ? 9 : 12 },
  filters: { gap: 8, paddingRight: 14, paddingVertical: 3 },
  filter: { minHeight: 40, borderWidth: 1, borderRadius: 12, justifyContent: "center", paddingHorizontal: 13 },
  filterText: { fontSize: 12, fontWeight: "700" },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  sectionTitle: { fontSize: 17, color: colors.text, fontWeight: "800" },
  sectionDescription: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  count: { fontSize: 14, color: colors.textMuted, fontWeight: "800" },
  sections: { gap: 22 }, section: { gap: 11 },
  historyFilters: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  historyFilter: { borderWidth: 1, borderRadius: 14, minHeight: 39, paddingHorizontal: 14, justifyContent: "center" },
  historyFilterText: { fontSize: 12, fontWeight: "700" },
  loadMore: { borderWidth: 1, minHeight: 48, borderRadius: 14, justifyContent: "center", alignItems: "center", flexDirection: "row", gap: 9, backgroundColor: colors.surface },
  loadMoreText: { fontSize: 13, fontWeight: "700" },
  pageInfo: { textAlign: "center", fontSize: 11, color: colors.textMuted },
  pagination: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 5, paddingTop: 6 },
  pageButton: { borderWidth: 1, backgroundColor: colors.surface, borderRadius: 13, minHeight: 42, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", gap: 4 },
  pageButtonText: { fontSize: 12, fontWeight: "700" },
  resultCount: { color: colors.textMuted, fontSize: 12 },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderRadius: radius.lg, flexDirection: "row", alignItems: "center", gap: 12, padding: 14, minHeight: 105 },
  cardBody: { flex: 1, gap: 5, minWidth: 0 },
  cardTitle: { fontSize: 15, fontWeight: "800", color: colors.text, lineHeight: 20 },
  cardDescription: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  cardFooter: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6, paddingTop: 2 },
  objectiveTag: { alignSelf: "flex-start", borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5 },
  objectiveText: { fontWeight: "700", fontSize: 10 },
  cardTime: { fontSize: 11, color: colors.textMuted },
  empty: { borderWidth: 1, borderRadius: radius.lg, minHeight: 135, alignItems: "center", justifyContent: "center", padding: 20, gap: 9 },
  emptyTitle: { fontWeight: "800", fontSize: 14, color: colors.text, textAlign: "center" },
  emptyText: { color: colors.textMuted, textAlign: "center", fontSize: 12, lineHeight: 19 },
  retry: { fontSize: 13, fontWeight: "800", textDecorationLine: "underline" },
  errorBlock: { gap: 8 },
  artifact: { borderWidth: 1, backgroundColor: colors.surface, borderRadius: radius.lg, padding: 15, gap: 13 },
  artifactHeading: { flexDirection: "row", alignItems: "center", gap: 12 },
  cardMeta: { color: colors.textMuted, fontSize: 11, lineHeight: 17 },
  artifactFields: { gap: 13, paddingHorizontal: 3 },
  artifactField: { gap: 3 },
  artifactText: { fontSize: 12, color: colors.text, lineHeight: 19 },
  artifactActions: { flexDirection: "row", flexWrap: "wrap", gap: 15 },
  pressed: { opacity: 0.75, transform: [{ scale: 0.985 }] }, disabled: { opacity: 0.5 },
  modalSafe: { flex: 1, justifyContent: "flex-end" },
  backdrop: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, backgroundColor: "rgba(15,31,25,.44)" },
  modalSurface: { backgroundColor: colors.surface, maxHeight: "92%", minHeight: "55%", borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: "hidden" },
  modalContent: { paddingHorizontal: 22, paddingTop: 24, paddingBottom: 30, gap: 20 },
  modalTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  backButton: { borderRadius: 24, borderWidth: 1, width: 42, height: 42, justifyContent: "center", alignItems: "center" },
  modalOverline: { fontSize: 10, fontWeight: "800", letterSpacing: 1.3 },
  detailIdentity: { flexDirection: "row", gap: 15, alignItems: "center" },
  modalTitle: { fontSize: 23, lineHeight: 29, color: colors.text, fontWeight: "800", letterSpacing: -0.7, marginBottom: 9 },
  modalDescription: { fontSize: 15, lineHeight: 23, color: colors.textMuted },
  instruction: { flexDirection: "row", gap: 12, borderWidth: 1, padding: 14, borderRadius: 15 },
  instructionLabel: { fontSize: 13, fontWeight: "800", color: colors.text, marginBottom: 5 },
  instructionText: { fontSize: 13, lineHeight: 20, color: colors.textMuted },
  metaPanel: { borderRadius: 16, padding: 16, borderWidth: 1, gap: 9, flexDirection: "row", alignItems: "center" },
  detailsSection: { gap: 14 },
  detailsHeading: { fontSize: 17, fontWeight: "800", color: colors.text },
  goalLine: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  goalLineText: { flex: 1, color: colors.textMuted, fontSize: 13, lineHeight: 20 },
  stepRow: { flexDirection: "row", gap: 13, alignItems: "flex-start" },
  stepNumber: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 17 },
  stepNumberText: { fontSize: 13, fontWeight: "800" },
  stepTitle: { fontSize: 14, fontWeight: "800", color: colors.text },
  stepDescription: { color: colors.textMuted, fontSize: 12, lineHeight: 19 },
  ruleNotice: { flexDirection: "row", padding: 13, borderRadius: 13, alignItems: "center", gap: 10 },
  ruleText: { flex: 1, color: colors.textMuted, lineHeight: 19, fontSize: 12 },
  modalFooter: { paddingHorizontal: 20, paddingTop: 13, paddingBottom: 16, borderTopColor: colors.border, borderTopWidth: 1 },
  beginButton: { borderRadius: 16, minHeight: 53, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12 },
  beginText: { fontWeight: "800", fontSize: 15, color: "#FFFFFF" },
});
