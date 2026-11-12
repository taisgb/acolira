import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo, ActivityIndicator, Alert, Animated, AppState, Modal, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, View, Image, useWindowDimensions,
} from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/lib/api";
import { idempotencyKey } from "@/lib/id";
import { formatAnswer, fieldLabel } from "@/features/tools/model/tool-runtime";
import type { ToolArtifact, ToolAssignment, ToolCatalogItem, ToolSession, ToolSessionSummary } from "@/lib/types";
import { ErrorText, Loading, TextButton } from "@/shared/ui";
import { PatientGoalsPanel } from "@/features/patient/goals/components/PatientGoalsPanel";
import { LibraryToolIcon } from "@/features/tools/components/LibraryToolIcon";
import { LibraryLoadError } from "@/features/tools/components/LibraryLoadError";
import { PatientEditorialSpaceHeader } from "@/features/professional-space/components/PatientEditorialSpaceHeader";
import { colors, radius } from "@/theme/tokens";
import { hapticSelection } from "@/lib/haptics";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import {
  MOBILE_LIBRARY_OBJECTIVES, mobileLibraryPrimaryObjective, mobileLibrarySearch,
} from "@/features/tools/model/library-objectives";


/** Ilustrações decorativas locais. Ferramentas não mapeadas mantêm o ícone existente. */
const TOOL_ILLUSTRATIONS = {
  pause: require("../../../../../assets/tool-illustrations/pausa_consciente.png"),
  body: require("../../../../../assets/tool-illustrations/escaneamento_corporal.png"),
  thought: require("../../../../../assets/tool-illustrations/registro_pensamento.png"),
  plan: require("../../../../../assets/tool-illustrations/planejamento_acao.png"),
  rest: require("../../../../../assets/tool-illustrations/ritual_relaxamento.png"),
  mindfulness: require("../../../../../assets/tool-illustrations/atencao_plena.png"),
  grounding: require("../../../../../assets/tool-illustrations/grounding_54321.png"),
  breathing: require("../../../../../assets/tool-illustrations/respiracao_guiada.png"),
} as const;
/** Imagens locais das etapas autoguiadas (SG-001 a SG-005).
 * O título evita aplicar uma ilustração incorreta a versões futuras do catálogo.
 * Imagens decorativas: os textos terapêuticos e a ordem das etapas vêm da API.
 */
const SELF_GUIDED_STEP_ILLUSTRATIONS: Record<string, Record<string, { title: string; source: number }>> = {
  "SG-001": {
    "01": { title: "Quanto tempo você quer praticar?", source: require("../../../../../assets/tool-illustrations/pause_step_time.png") },
    "02": { title: "Antes de começar", source: require("../../../../../assets/tool-illustrations/pause_step_stop.png") },
    "03": { title: "Acompanhe no seu ritmo", source: require("../../../../../assets/tool-illustrations/step_breath.png") },
    "04": { title: "Prática concluída", source: require("../../../../../assets/tool-illustrations/step_complete.png") },
  },
  "SG-002": {
    "01": { title: "Olhe ao seu redor", source: require("../../../../../assets/tool-illustrations/step_eye.png") },
    "02": { title: "Perceba o contato", source: require("../../../../../assets/tool-illustrations/step_touch.png") },
    "03": { title: "Escute", source: require("../../../../../assets/tool-illustrations/step_hear.png") },
    "04": { title: "Perceba cheiros", source: require("../../../../../assets/tool-illustrations/step_scent.png") },
    "05": { title: "Perceba um sabor ou sensação", source: require("../../../../../assets/tool-illustrations/step_taste.png") },
    "06": { title: "Volte ao ambiente", source: require("../../../../../assets/tool-illustrations/pause_step_next.png") },
  },
  "SG-003": {
    "01": { title: "Escolha a duração", source: require("../../../../../assets/tool-illustrations/pause_step_time.png") },
    "02": { title: "Encontre uma posição possível", source: require("../../../../../assets/tool-illustrations/step_posture.png") },
    "03": { title: "Observe a respiração", source: require("../../../../../assets/tool-illustrations/step_breath.png") },
    "04": { title: "Perceba sons e sensações", source: require("../../../../../assets/tool-illustrations/step_hear.png") },
    "05": { title: "Quando um pensamento aparecer", source: require("../../../../../assets/tool-illustrations/step_thought.png") },
    "06": { title: "Encerrar", source: require("../../../../../assets/tool-illustrations/pause_step_next.png") },
  },
  "SG-004": {
    "01": { title: "Escolha a duração", source: require("../../../../../assets/tool-illustrations/pause_step_time.png") },
    "02": { title: "Antes de começar", source: require("../../../../../assets/tool-illustrations/step_posture.png") },
    "03": { title: "Pés e pernas", source: require("../../../../../assets/tool-illustrations/step_feet.png") },
    "04": { title: "Tronco e mãos", source: require("../../../../../assets/tool-illustrations/step_torso.png") },
    "05": { title: "Ombros, rosto e cabeça", source: require("../../../../../assets/tool-illustrations/step_head.png") },
    "06": { title: "Corpo como um todo", source: require("../../../../../assets/tool-illustrations/step_wholebody.png") },
  },
  "SG-005": {
    "01": { title: "Quanto tempo você tem?", source: require("../../../../../assets/tool-illustrations/pause_step_time.png") },
    "02": { title: "Pare por um instante", source: require("../../../../../assets/tool-illustrations/pause_step_stop.png") },
    "03": { title: "Perceba", source: require("../../../../../assets/tool-illustrations/pause_step_notice.png") },
    "04": { title: "Pergunte a si", source: require("../../../../../assets/tool-illustrations/pause_step_ask.png") },
    "05": { title: "Escolha o próximo passo", source: require("../../../../../assets/tool-illustrations/pause_step_next.png") },
  },
};

function stepIllustration(code: string, key: string, title: string): number | null {
  const mapping = SELF_GUIDED_STEP_ILLUSTRATIONS[code]?.[key];
  return mapping?.title === title ? mapping.source : null;
}

function illustrationKey(label: string): keyof typeof TOOL_ILLUSTRATIONS | null {
  const name = label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (name.includes("pausa consciente")) return "pause";
  if (name.includes("escaneamento corporal")) return "body";
  if (name.includes("pensamento automatico")) return "thought";
  if (name.includes("planejamento de acao")) return "plan";
  if (name.includes("ritual de relaxamento")) return "rest";
  if (name.includes("atencao plena")) return "mindfulness";
  if (name.includes("grounding") && (name.includes("5-4-3-2-1") || name.includes("54321"))) return "grounding";
  if (name.includes("respiracao guiada")) return "breathing";
  return null;
}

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
  const { homeTarget, requestId } = useLocalSearchParams<{
    homeTarget?: string;
    requestId?: string;
  }>();
  const lastHandledRequest = useRef<string | null>(null);
  const { palette } = useProfessionalSpace();
  const { width } = useWindowDimensions();
  const isCompact = width < 375;
  const reduced = useReducedMotion();
  const [mainTab, setMainTab] = useState<MainTab>(homeTarget === "goals" ? "goals" : "library");
  const [libraryTab, setLibraryTab] = useState<LibraryTab>(homeTarget === "activities" ? "assigned" : "self");
  const [search, setSearch] = useState("");
  const [preview, setPreview] = useState<ToolPreview | null>(null);
  const [selfGuided, setSelfGuided] = useState<ToolCatalogItem[]>([]);
  const [assignments, setAssignments] = useState<ToolAssignment[]>([]);
  const [artifacts, setArtifacts] = useState<ToolArtifact[]>([]);
  const [artifactLoading, setArtifactLoading] = useState(false);
  const [artifactRevision, setArtifactRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [selfLoadError, setSelfLoadError] = useState(false);
  const [assignmentsLoadError, setAssignmentsLoadError] = useState(false);
  const serial = useRef(0);
  const active = useRef(false);
  const operation = useRef(false);
  const entrance = useSoftEntrance(`${mainTab}:${libraryTab}`, reduced);

  const load = useCallback(async () => {
    const request = ++serial.current;
    setLoading(true);
    setError("");
    setSelfLoadError(false);
    setAssignmentsLoadError(false);
    // Limpar o estado anterior antes de mudar de paciente ou refazer a consulta.
    setSelfGuided([]);
    setAssignments([]);
    try {
      // Falhas de atividades indicadas não podem esconder recursos autoguiados.
      const [selfResult, assignmentsResult] = await Promise.allSettled([
        api<ToolCatalogItem[]>("/tools/self-guided"),
        api<ToolAssignment[]>("/me/tool-assignments?limit=100&offset=0"),
      ]);
      if (!active.current || serial.current !== request) return;
      if (selfResult.status === "fulfilled") setSelfGuided(selfResult.value);
      else setSelfLoadError(true);
      if (assignmentsResult.status === "fulfilled") setAssignments(assignmentsResult.value);
      else setAssignmentsLoadError(true);
      // NÃO consultar /therapeutic-tools no perfil paciente: rota reservada
      // à psicóloga. As atividades indicadas usam dados autorizados da API.
    } catch {
      if (active.current && serial.current === request) {
        setSelfLoadError(true);
        setAssignmentsLoadError(true);
      }
    } finally {
      if (active.current && serial.current === request) setLoading(false);
    }
  }, []);

  // Seleciona a área solicitada pela Home, inclusive se a aba Ferramentas
  // já estiver montada. Não reverte escolhas manuais ao retornar à tela.
  useFocusEffect(useCallback(() => {
    if (homeTarget !== "activities" && homeTarget !== "goals") return;

    const requestKey = `${homeTarget}:${requestId ?? ""}`;
    if (lastHandledRequest.current === requestKey) return;
    lastHandledRequest.current = requestKey;

    setSearch("");
    setPreview(null);
    if (homeTarget === "activities") {
      setMainTab("library");
      setLibraryTab("assigned");
    } else {
      setMainTab("goals");
    }
  }, [homeTarget, requestId]));

  useFocusEffect(useCallback(() => {
    active.current = true;
    // Only fetch therapeutic library material while this area is actually visible.
    // Só carregar a biblioteca terapêutica quando a aba estiver aberta, para não expor dados sensíveis.
    if (mainTab === "library") void load();
    else setLoading(false);
    return () => {
      active.current = false;
      serial.current++;
      setSelfGuided([]); setAssignments([]);
      setArtifacts([]); setSearch(""); setPreview(null);
      setBusy(""); setError(""); setSelfLoadError(false); setAssignmentsLoadError(false);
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
    //Esconder uma pré-visualização aberta de ferramenta quando o app sai do primeiro plano.
    // Não reter buscas privadas enquanto o app estiver inativo.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") { setPreview(null); setSearch(""); setArtifacts([]); }
      else if (mainTab === "library" && libraryTab === "artifacts") setArtifactRevision((value) => value + 1);
    });
    return () => subscription.remove();
  }, [mainTab, libraryTab]);

  const toolByVersion = useMemo(
    () => new Map(selfGuided.map((tool) => [tool.toolVersionId, tool])),
    [selfGuided],
  );
  const activeAssignments = useMemo(() => assignments.filter((item) => item.status === "ACTIVE"), [assignments]);
  const needle = mobileLibrarySearch(search);
  const visibleTool = useCallback((tool: ToolCatalogItem) => {
    const definition = tool.definition;
    return !needle || mobileLibrarySearch([
      definition.name, definition.description, ...definition.approaches,
      ...definition.goals, ...definition.topics, objectiveLabel(definition.code),
    ].join(" ")).includes(needle);
  }, [needle]);
  const filteredAssignments = useMemo(
    () => activeAssignments.filter((assignment) => {
      const tool = toolByVersion.get(assignment.toolVersionId);
      if (tool) return visibleTool(tool);
      return !needle || mobileLibrarySearch(assignment.toolName).includes(needle);
    }), [activeAssignments, toolByVersion, visibleTool, needle],
  );
  const filteredSelf = useMemo(() => selfGuided.filter(visibleTool), [selfGuided, visibleTool]);
  const resultCount = libraryTab === "self" ? filteredSelf.length : filteredAssignments.length;
  const libraryDataError = libraryTab === "self" ? selfLoadError : libraryTab === "assigned" ? assignmentsLoadError : false;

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
    hapticSelection(); setSearch(""); setLibraryTab(next);
  }
  function showTool(tool: ToolCatalogItem, assignment?: ToolAssignment) {
    hapticSelection(); setPreview({ tool, assignment });
  }

  return (
    <SafeAreaView style={styles.pageSafe} edges={["top", "left", "right"]}>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.pageContent, isCompact && styles.pageCompact]}>
        <PatientEditorialSpaceHeader />
        <View style={styles.header}>
          <Text style={[styles.heading, isCompact && styles.headingCompact]} accessibilityRole="header">Ferramentas</Text>
          <Text style={styles.subtitle}>Atividades e metas para apoiar seu acompanhamento entre as sessões.</Text>
        </View>

      <View style={[styles.primaryTabs, { borderColor: palette.border, backgroundColor: palette.faint }]} accessibilityRole="tablist">
        {([
          { id: "goals", label: "Minhas metas", icon: "flag-outline" },
          { id: "library", label: "Biblioteca", icon: "book-outline" },
        ] as const).map((item) => (
          <Pressable key={item.id} accessibilityRole="tab" accessibilityState={{ selected: mainTab === item.id }}
            onPress={() => chooseMain(item.id)} style={[styles.primaryTab, mainTab === item.id && { backgroundColor: palette.strong }]}>
            <Ionicons name={item.icon} size={17} color={mainTab === item.id ? colors.textOnAction : palette.strong} />
            <Text style={[styles.primaryTabLabel, { color: mainTab === item.id ? colors.textOnAction : palette.strong }]}>{item.label}</Text>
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
                      backgroundColor: selected ? palette.strong : colors.surface }]}
                    onPress={() => chooseLibrary(item.id)}>
                    <Ionicons name={item.icon} size={16} color={selected ? colors.textOnAction : colors.textMuted} />
                    <Text style={[styles.secondaryLabel, { color: selected ? colors.textOnAction : colors.textMuted }]}>{item.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {!loading && libraryDataError ? (
              <LibraryLoadError palette={palette} onRetry={() => void load()} />
            ) : (
              <>
            {!loading && (libraryTab === "self" || libraryTab === "assigned") &&
              (selfGuided.length > 0 || activeAssignments.length > 0) ? (
              <View style={styles.toolbar}>
                <View style={[styles.searchBox, { borderColor: palette.border }]}>
                  <Ionicons name="search-outline" size={20} color={colors.textMuted} />
                  <TextInput value={search} onChangeText={setSearch} placeholder="Buscar ferramentas ou objetivos"
                    placeholderTextColor={colors.textSubtle} autoCorrect={false} maxLength={100}
                    accessibilityLabel="Buscar na biblioteca terapêutica" style={styles.searchInput} />
                  {search ? <Pressable accessibilityRole="button" accessibilityLabel="Limpar busca" onPress={() => setSearch("")}
                    hitSlop={10}><Ionicons name="close-circle" size={19} color={colors.textMuted} /></Pressable> : null}
                </View>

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
                        : "Tente buscar por outro termo."}</Text>
                    {Boolean(search) ? (
                      <Pressable accessibilityRole="button" onPress={() => setSearch("")}>
                        <Text style={[styles.retry, { color: palette.strong }]}>Limpar busca</Text>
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
                <Heading title="Seus cartões" subtitle="Conteúdos reutilizáveis de atividades anteriores" count={artifacts.length} />
                {artifacts.length ? artifacts.map((artifact) => (
                  <View key={artifact.id} style={[styles.artifact, { borderColor: palette.border }]}>
                    <View style={styles.artifactHeading}>
                      <LibraryToolIcon code={artifact.session.definition.code} color={palette.strong} background={palette.soft} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cardTitle}>{artifact.session.definition.name}</Text>
                        <Text style={styles.cardMeta}>{artifact.status === "ACTIVE" ? "Cartão ativo" : "Arquivado"} · Versão {artifact.version}</Text>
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
                        <TextButton accentColor={palette.strong} disabled={Boolean(busy)} onPress={() => void start(artifact.session.toolVersionId, artifact.session.assignmentId ?? undefined, { artifactVersionId: artifact.versionId })}>Usar cartão</TextButton>
                        <TextButton accentColor={palette.strong} disabled={Boolean(busy)} onPress={() => void start(artifact.session.toolVersionId, artifact.session.assignmentId ?? undefined, { replaceArtifactId: artifact.id })}>Nova versão</TextButton>
                        <TextButton danger disabled={Boolean(busy)} onPress={() => archive(artifact)}>Arquivar</TextButton>
                      </View>
                    ) : null}
                  </View>
                )) : <EmptyLibrary palette={palette} icon="albums-outline" label="Nenhum cartão salvo até agora." />}
              </View>)
            ) : null}
              </>
            )}
          </View>
        )}
      </Animated.View>
      </ScrollView>

      <Modal visible={Boolean(preview)} transparent animationType={reduced ? "none" : "fade"} onRequestClose={() => setPreview(null)}>
        <SafeAreaView style={styles.modalSafe}>
          <Pressable style={styles.backdrop} accessibilityLabel="Fechar detalhes da ferramenta" accessibilityRole="button" onPress={() => setPreview(null)} />
          <View style={styles.modalSurface}>
            <ScrollView key={preview?.tool.toolVersionId ?? "closed"} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.modalContent}>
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
                    {illustrationKey(preview.tool.definition.name) ? (
                      <Image
                        source={TOOL_ILLUSTRATIONS[illustrationKey(preview.tool.definition.name)!]}
                        style={styles.detailIllustration}
                        resizeMode="contain"
                        accessible={false}
                        accessibilityIgnoresInvertColors
                      />
                    ) : (
                      <LibraryToolIcon code={preview.tool.definition.code} color={palette.strong} background={palette.soft} size={65} />
                    )}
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
                      {preview.tool.definition.steps.map((step, index) => {
                        const stepImage = stepIllustration(preview.tool.definition.code, step.key, step.title);
                        return (
                        <View key={step.id} style={styles.stepRow}>
                          <View style={[styles.stepNumber, { backgroundColor: palette.soft }]}>
                            <Text style={[styles.stepNumberText, { color: palette.strong }]}>{index + 1}</Text>
                          </View>
                          {stepImage ? (
                            <Image
                              source={stepImage}
                              style={styles.stepIllustration}
                              resizeMode="contain"
                              accessible={false}
                              accessibilityIgnoresInvertColors
                            />
                          ) : null}
                          <View style={{ flex: 1, gap: 3 }}>
                            <Text style={styles.stepTitle}>{step.title}</Text>
                            <Text style={styles.stepDescription}>{step.description}</Text>
                          </View>
                        </View>
                        );
                      })}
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
                  {busy ? <ActivityIndicator size="small" color={colors.textOnAction} /> : <><Text style={styles.beginText}>Começar atividade</Text><Ionicons name="arrow-forward" color={colors.textOnAction} size={20} /></>}
                </Pressable>
              </View>
            ) : null}
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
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
  const illustration = illustrationKey(title);
  const animatePress = (toValue: number) => {
    if (reduced) return;
    scale.stopAnimation();
    Animated.spring(scale, { toValue, useNativeDriver: true, speed: 28, bounciness: 1 }).start();
  };
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Ver atividade ${title}`}
        onPress={onPress} onPressIn={() => animatePress(0.987)} onPressOut={() => animatePress(1)}
        style={({ pressed }) => [styles.card, { borderColor: palette.border }, pressed && reduced && styles.pressed]}>
        {illustration ? (
          <Image source={TOOL_ILLUSTRATIONS[illustration]} style={styles.cardIllustration} resizeMode="contain"
            accessibilityIgnoresInvertColors />
        ) : <LibraryToolIcon code={code} color={palette.strong} background={palette.soft} size={76} />}
        <View style={styles.cardBody}>
          <Text style={styles.cardTitle} numberOfLines={3}>{title}</Text>
          <Text style={styles.cardDescription} numberOfLines={4}>{description}</Text>
          <View style={styles.cardFooter}>
            {time ? <View style={[styles.durationPill, { backgroundColor: palette.faint }]}>
              <Ionicons name="time-outline" size={13} color={palette.strong} />
              <Text style={[styles.cardTime, { color: palette.strong }]}>{time}</Text>
            </View> : <Text style={styles.cardTime}>No seu ritmo</Text>}
            <View style={[styles.cardPlay, { backgroundColor: palette.strong }]}>
              <Ionicons name="play" size={19} color={colors.textOnAction} style={{ marginLeft: 2 }} />
            </View>
          </View>
        </View>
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
  pageSafe: { flex: 1, backgroundColor: colors.background },
  pageContent: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 44 },
  pageCompact: { paddingHorizontal: 15 },
  header: { paddingTop: 23, paddingBottom: 8, gap: 6 },
  heading: { fontSize: 32, lineHeight: 39, fontWeight: "800", letterSpacing: -1.1, color: colors.text },
  headingCompact: { fontSize: 29, lineHeight: 36 },
  subtitle: { fontSize: 13.5, lineHeight: 20, color: colors.textMuted },
  primaryTabs: { borderRadius: 999, borderWidth: 1, padding: 5, flexDirection: "row", gap: 5, marginTop: 22 },
  primaryTab: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", borderRadius: 999, minHeight: 48, gap: 7, paddingHorizontal: 6 },
  primaryTabLabel: { fontWeight: "800", fontSize: 13 },
  goalsArea: { paddingTop: 19, paddingBottom: 12 },
  libraryArea: { paddingTop: 23, paddingBottom: 18, gap: 20 },
  introRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  introIcon: { width: 48, height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  introTitle: { fontSize: 18, color: colors.text, fontWeight: "800", letterSpacing: -0.45 },
  introSubtitle: { fontSize: 12, color: colors.textMuted, lineHeight: 18, marginTop: 3 },
  secondaryTabs: { flexDirection: "row", gap: 10, paddingVertical: 5, paddingRight: 18 },
  secondaryChip: { flexDirection: "row", alignItems: "center", borderRadius: 999, borderWidth: 1, gap: 8, paddingHorizontal: 17, minHeight: 46 },
  secondaryLabel: { fontSize: 13, fontWeight: "700" },
  toolbar: { gap: 13 },
  searchBox: { backgroundColor: colors.surface, minHeight: 49, borderWidth: 1, borderRadius: 14, alignItems: "center", flexDirection: "row", paddingHorizontal: 14, gap: 10 },
  searchInput: { flex: 1, minWidth: 0, fontSize: 14, color: colors.text, paddingVertical: Platform.OS === "android" ? 9 : 12 },
  filters: { gap: 8, paddingRight: 14, paddingVertical: 3 },
  filter: { minHeight: 40, borderWidth: 1, borderRadius: 999, justifyContent: "center", paddingHorizontal: 13 },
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
  card: { backgroundColor: colors.surface, borderWidth: 1, borderRadius: 23, flexDirection: "row", alignItems: "center", gap: 12, padding: 11, minHeight: 126 },
  cardIllustration: { width: 88, height: 88, borderRadius: 17, flexShrink: 0 },
  cardPlay: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", marginLeft: "auto" },
  durationPill: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 99 },
  cardBody: { flex: 1, gap: 5, minWidth: 0 },
  cardTitle: { fontSize: 15, fontWeight: "800", color: colors.text, lineHeight: 20 },
  cardDescription: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  cardFooter: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", justifyContent: "space-between", minHeight: 38, gap: 6, paddingTop: 2 },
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
  detailIllustration: { width: 76, height: 76, borderRadius: 17, flexShrink: 0 },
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
  stepIllustration: { width: 50, height: 50, borderRadius: 12, flexShrink: 0 },
  stepNumber: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 17 },
  stepNumberText: { fontSize: 13, fontWeight: "800" },
  stepTitle: { fontSize: 14, fontWeight: "800", color: colors.text },
  stepDescription: { color: colors.textMuted, fontSize: 12, lineHeight: 19 },
  ruleNotice: { flexDirection: "row", padding: 13, borderRadius: 13, alignItems: "center", gap: 10 },
  ruleText: { flex: 1, color: colors.textMuted, lineHeight: 19, fontSize: 12 },
  modalFooter: { paddingHorizontal: 20, paddingTop: 13, paddingBottom: 16, borderTopColor: colors.border, borderTopWidth: 1 },
  beginButton: { borderRadius: 999, minHeight: 53, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12 },
  beginText: { fontWeight: "800", fontSize: 15, color: colors.textOnAction },
});
