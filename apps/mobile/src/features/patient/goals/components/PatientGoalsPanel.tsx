import { useCallback, useRef, useState } from "react";
import { Alert, ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/lib/api";
import { GoalDailyCheckin, isCheckinGoal } from "@/features/goals/components/GoalDailyCheckin";
import { GoalEvolution } from "@/features/goals/components/GoalEvolution";
import type { CareGoal, Relationship } from "@/lib/types";
import { useAuth } from "@/providers/auth-provider";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import { colors, radius } from "@/theme/tokens";
import { GoalVisualIcon } from "@/features/goals/model/goal-visuals";
import { weeklyFrequencyProgress } from "@/features/goals/model/goal-weekly-progress";
import { timesPerWeek, weeklyProgress, weeklyProgressSpoken } from "@/features/goals/model/frequency-text";

const stateLabel: Record<CareGoal["status"], string> = {
  PROPOSED: "Aguardando sua decisão",
  ACTIVE: "Em acompanhamento",
  COMPLETED: "Concluída",
  DECLINED: "Recusada",
  WITHDRAWN: "Compartilhamento retirado",
};

function formatValue(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "Não definido";
  return value.toLocaleString("pt-BR", { maximumFractionDigits: 4 });
}

/** Sem unidades inventadas, sem conversão de escalas e sem inferência de progresso clínico. */
function decimalValue(raw: string): number | null {
  const compact = raw.trim().replace(/\s/g, "");
  if (!/^-?\d+(?:[,.]\d+)?$/.test(compact)) return null;
  const value = Number(compact.replace(",", "."));
  return Number.isFinite(value) && value >= -1000000 && value <= 1000000 ? value : null;
}

/** Numeric measurement is permitted only with a real unit, never for qualitative goals. */
function supportsNumericObservation(goal: CareGoal): boolean {
  if (goal.trackingType === "QUALITATIVE" || isCheckinGoal(goal)) return false;
  if (goal.trackingType === "QUANTITATIVE") return goal.unit.trim().length > 0;
  // Legacy goals: only show the numeric field when a unit and scale were defined.
  return !!goal.unit.trim() && (goal.baseline !== null || goal.target !== null);
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "Data indisponível" : date.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
}


/**
 * Metas com dados da API autenticada. A interface não concede acesso a outros pacientes.
 * Ao desfocar a aba, limpa os objetivos e os valores digitados da memória da tela.
 */
export function PatientGoalsPanel() {
  const { user } = useAuth();
  const { palette } = useProfessionalSpace();
  const [goals, setGoals] = useState<CareGoal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [view, setView] = useState<"today"|"active"|"history">("today");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [qualitativeOutcome, setQualitativeOutcome] = useState<"PRACTICED"|"DIFFICULT"|"NOT_TODAY"|null>(null);
  const [qualitativeNote, setQualitativeNote] = useState("");
  const serial = useRef(0);
  const working = useRef(false);
  const focused = useRef(false);

  const load = useCallback(async () => {
    const request = ++serial.current;
    setLoading(true);
    setError("");
    // Nunca mantenha registros de outra conta enquanto aguarda o novo carregamento.
    setGoals([]);
    try {
      // O paciente pode ter metas históricas de outros vínculos.
      // Nesta tela mostramos apenas as da(s) profissional(is) ainda vinculada(s).
      const [list, relationships] = await Promise.all([
        api<CareGoal[]>("/care-goals"),
        api<Relationship[]>("/relationships?limit=100"),
      ]);
      const activeProfessionals = new Set(relationships.filter((relation) => relation.status === "ACTIVE").map((relation) => relation.psychologistId));
      if (focused.current && serial.current === request) {
        setGoals(list.filter((goal) => activeProfessionals.has(goal.psychologistId)));
      }
    } catch {
      if (focused.current && serial.current === request) setError("Não foi possível consultar suas metas. Tente novamente.");
    } finally {
      if (focused.current && serial.current === request) setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    void load();
    return () => {
      focused.current = false;
      serial.current++;
      setGoals([]);
      setError("");
      setDraft("");
      setQualitativeOutcome(null);
      setQualitativeNote("");
      setEditingId(null);
      setDetailId(null);
      setView("today");
      setHistoryPage(1);
    };
  }, [load]));

  async function changeStatus(goal: CareGoal, status: "ACTIVE" | "DECLINED" | "WITHDRAWN") {
    if (working.current) return;
    working.current = true;
    setBusyId(goal.id);
    setError("");
    try {
      await api(`/care-goals/${goal.id}`, {
        method: "PATCH",
        body: JSON.stringify({ expectedVersion: goal.version, status }),
      });
      setEditingId(null);
      setDraft("");
      if (focused.current) await load();
    } catch {
      if (focused.current) {
        await load();
        setError("Não foi possível salvar a alteração. Confira sua conexão e atualize as metas.");
      }
    } finally {
      working.current = false;
      setBusyId(null);
    }
  }

  async function saveObservation(goal: CareGoal) {
    const value = decimalValue(draft);
    if (value === null || working.current) return;
    working.current = true;
    setBusyId(goal.id);
    setError("");
    try {
      await api(`/care-goals/${goal.id}/observations`, {
        method: "POST",
        body: JSON.stringify({ value }),
      });
      setDraft("");
      setQualitativeOutcome(null);
      setQualitativeNote("");
      setEditingId(null);
      if (focused.current) await load();
    } catch {
      if (focused.current) {
        await load();
        setError("Não foi possível registrar o valor. Atualize as metas antes de tentar novamente.");
      }
    } finally {
      working.current = false;
      setBusyId(null);
    }
  }

  async function saveQualitative(goal: CareGoal) {
    if (!qualitativeOutcome || working.current || goal.trackingType !== "QUALITATIVE") return;
    working.current = true;
    setBusyId(goal.id);
    try {
      await api(`/care-goals/${goal.id}/observations`, { method: "POST", body: JSON.stringify({
        kind: "QUALITATIVE", outcome: qualitativeOutcome, note: qualitativeNote.trim() || null,
      }) });
      setEditingId(null);setQualitativeOutcome(null);setQualitativeNote("");
      if (focused.current) await load();
    } catch {
      if (focused.current) setError("Não foi possível salvar sua experiência. Tente novamente.");
    } finally {
      working.current = false;setBusyId(null);
    }
  }

  const sortedGoals = [...goals].sort((a, b) => {
    const importance: Record<CareGoal["status"], number> = { PROPOSED: 0, ACTIVE: 1, COMPLETED: 2, WITHDRAWN: 3, DECLINED: 4 };
    return importance[a.status] - importance[b.status] || b.createdAt.localeCompare(a.createdAt);
  });

  // Navegação somente visual: preserva o mesmo conjunto de dados autorizado pela API.
  const today = new Date();
  const todayISO = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,"0")}-${String(today.getDate()).padStart(2,"0")}`;
  const visibleGoals = sortedGoals.filter(goal => {
    if (view === "history") return false;
    if (view === "active") return goal.status === "ACTIVE" || goal.status === "PROPOSED";
    if (goal.status === "PROPOSED") return true;
    // Ações concluídas hoje continuam visíveis até o fim do dia, sem inventar histórico de conclusão.
    if (goal.status === "COMPLETED" && goal.trackingType === "ACTION") {
      return goal.observations.some(o => "kind" in o && o.kind === "CHECKIN" && o.date === todayISO && o.outcome === "DONE");
    }
    if (goal.status !== "ACTIVE") return false;
    if (!isCheckinGoal(goal)) return true;
    if (goal.trackingType === "ACTION" && goal.observations.some(o => "kind" in o && o.kind === "CHECKIN" && o.outcome === "DONE")) return false;
    return !goal.observations.some(o => "kind" in o && o.kind === "CHECKIN" && o.date === todayISO);
  });

  const historyEntries=goals.flatMap(goal=>goal.observations.map(observation=>({goal,observation})))
    .sort((a,b)=>b.observation.createdAt.localeCompare(a.observation.createdAt));
  const historySize=8;
  const totalPages=Math.max(1,Math.ceil(historyEntries.length/historySize));
  const safeHistoryPage=Math.min(historyPage,totalPages);

  return (
    <View style={styles.section}>
      {loading && goals.length === 0 ? (
        <View style={[styles.loadingBox, { borderColor: palette.border }]}>
          <ActivityIndicator color={palette.strong} />
          <Text style={styles.caption}>Carregando metas…</Text>
        </View>
      ) : error && goals.length === 0 ? (
        <View style={[styles.emptyBox, { borderColor: palette.border }]}>
          <Ionicons name="alert-circle-outline" size={24} color={palette.strong} />
          <Text accessibilityRole="alert" style={styles.emptyTitle}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={() => void load()} style={[styles.outlineButton, { borderColor: palette.border }]}>
            <Text style={[styles.outlineButtonText, { color: palette.strong }]}>Tentar novamente</Text>
          </Pressable>
        </View>
      ) : goals.length === 0 ? (
        <View style={[styles.emptyBox, { borderColor: palette.border, backgroundColor: palette.faint }]}>
          <Ionicons name="flag-outline" size={25} color={palette.strong} />
          <Text style={styles.emptyTitle}>Nenhuma meta proposta até agora</Text>
          <Text style={styles.caption}>Quando sua psicóloga propuser um objetivo, ele aparecerá aqui para você avaliar.</Text>
        </View>
      ) : (
        <>
          <View style={styles.tabs} accessibilityRole="tablist">
            {([
              ["today", "Hoje"],
              ["active", "Em acompanhamento"],
              ["history", "Histórico"],
            ] as const).map(([id,label]) => (
              <Pressable key={id} accessibilityRole="tab" accessibilityState={{selected:view===id}} onPress={()=>{setView(id);setHistoryPage(1);setDetailId(null);setEditingId(null);setDraft("");setQualitativeNote("");setQualitativeOutcome(null);}}
                style={[styles.tab, id==="active" && styles.tabWide, {borderColor:view===id?palette.strong:palette.border,backgroundColor:view===id?palette.strong:colors.surface}]}>
                <Text style={[styles.tabText,{color:view===id?colors.textOnAction:colors.text}]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          {view === "history" && <View style={{gap:10}}>
            <Text style={{fontSize:15,fontWeight:"700",color:colors.text}}>Histórico de registros</Text>
            <Text style={{fontSize:12,lineHeight:18,color:colors.textMuted}}>Registros anteriores, incluindo metas que ainda estão em acompanhamento.</Text>
            {historyEntries.length===0 && <View style={styles.emptyFilter}><Ionicons name="time-outline" size={20} color={palette.strong}/><Text style={styles.filterEmptyText}>Ainda não há registros.</Text></View>}
            {historyEntries.slice((safeHistoryPage-1)*historySize,safeHistoryPage*historySize).map(({goal,observation})=>{
              const result="kind" in observation ? observation.kind==="CHECKIN" ? ({DONE:"Consegui",PARTIAL:"Parcialmente",NOT_DONE:"Não consegui",NO_OPPORTUNITY:"Sem oportunidade"} as const)[observation.outcome] : ({PRACTICED:"Consegui praticar",DIFFICULT:"Tive dificuldades",NOT_TODAY:"Não consegui hoje"} as const)[observation.outcome] : `${observation.value} ${goal.unit}`;
              return <View key={`${goal.id}-${observation.id}`} style={[styles.goalCard,{borderColor:palette.border,padding:14,gap:7}]}>
                <View style={{flexDirection:"row",alignItems:"center",gap:9}}><GoalVisualIcon visual={goal.visual} badgeSize={33} size={17}/><Text style={{fontSize:13,fontWeight:"700",color:colors.text,flexShrink:1}}>{goal.title}</Text></View>
                <Text style={{fontSize:13,color:palette.strong}}>{result}</Text>
                <Text style={{fontSize:11,color:colors.textMuted}}>{formatDate("kind" in observation && observation.kind==="CHECKIN"?`${observation.date}T12:00:00`:observation.createdAt)}</Text>
                {"kind" in observation && observation.note?<Text style={{fontSize:12,lineHeight:19,color:colors.textMuted}}>{observation.note}</Text>:null}
              </View>;
            })}
            {totalPages>1&&<View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:9}}>
              <Pressable accessibilityRole="button" disabled={safeHistoryPage===1} onPress={()=>setHistoryPage(safeHistoryPage-1)} style={{minHeight:44,justifyContent:"center",opacity:safeHistoryPage===1?.4:1}}><Text style={{fontWeight:"700",color:palette.strong}}>Anterior</Text></Pressable>
              <Text style={{fontSize:12,color:colors.textMuted}}>Página {safeHistoryPage} de {totalPages}</Text>
              <Pressable accessibilityRole="button" disabled={safeHistoryPage===totalPages} onPress={()=>setHistoryPage(safeHistoryPage+1)} style={{minHeight:44,justifyContent:"center",opacity:safeHistoryPage===totalPages?.4:1}}><Text style={{fontWeight:"700",color:palette.strong}}>Próxima</Text></Pressable>
            </View>}
          </View>}
          {view!=="history" && visibleGoals.length===0 && <View style={styles.emptyFilter}><Ionicons name="checkmark-circle-outline" color={palette.strong} size={23}/><Text style={styles.filterEmptyText}>{view==="today"?"Nenhuma meta aguardando registro hoje.":"Nenhuma meta em acompanhamento."}</Text></View>}
          {visibleGoals.map((goal) => {
            const isProposed = goal.status === "PROPOSED";
            const isActive = goal.status === "ACTIVE";
            const isCompleted = goal.status === "COMPLETED";
            const dailyGoal=isCheckinGoal(goal);
            const measuredGoal = supportsNumericObservation(goal);
            const isBusy = busyId !== null;
            const current = [...goal.observations].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
            const expanded = editingId === goal.id;
            const qualitativeGoal = goal.trackingType === "QUALITATIVE";
            const valid = decimalValue(draft) !== null;
            return (
              <View key={goal.id} style={[styles.goalCard, { borderColor: palette.border }]}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: detailId === goal.id }}
                  accessibilityLabel={`${goal.title}. ${stateLabel[goal.status]}. ${detailId === goal.id ? "Recolher detalhes" : "Abrir detalhes e ações"}`}
                  onPress={() => {
                    if (detailId === goal.id) {
                      setDetailId(null);setEditingId(null);setDraft("");setQualitativeOutcome(null);setQualitativeNote("");
                    } else {
                      setDetailId(goal.id);setEditingId(null);setDraft("");setQualitativeOutcome(null);setQualitativeNote("");
                    }
                  }} style={({pressed})=>[styles.goalHeading,pressed&&{opacity:.72}]}>
                  <GoalVisualIcon visual={goal.visual} size={24} badgeSize={52}/>
                  <View style={styles.goalHeadingCopy}>
                    <Text style={styles.goalTitle}>{goal.title}</Text>
                    <View style={[styles.statusPill, {
                      backgroundColor: isCompleted ? "#E5F3E9" : palette.faint,
                    }]}>
                      <Text style={[styles.statusText, { color: isCompleted ? "#18754C" : palette.strong }]}>{stateLabel[goal.status]}</Text>
                    </View>
                  </View>
                  <View style={[styles.chevronBadge,{backgroundColor:palette.faint}]}>
                    <Ionicons name={detailId===goal.id ? "chevron-up" : "chevron-forward"} size={20} color={palette.strong}/>
                  </View>
                </Pressable>
                <View style={styles.goalPurpose}>
                  <Text style={styles.goalPurposeLabel}>Objetivo</Text>
                  <Text style={styles.goalMeasurement}>{goal.measurement}</Text>
                </View>
                {(() => {
                  const progress = weeklyFrequencyProgress(goal);
                  if (progress) return (
                    <View style={styles.progressArea} accessible accessibilityLabel={`Realizações registradas nesta semana: ${weeklyProgressSpoken(progress.done, progress.target)}. Sem registro não significa falha.`}>
                      <View style={[styles.progressTrack, { backgroundColor: palette.soft }]}>
                        <View style={[styles.progressFill, {backgroundColor:palette.strong,width: `${Math.min(100,(progress.done / progress.target) * 100)}%` as `${number}%`}]} />
                      </View>
                      <Text style={styles.progressCount}>{weeklyProgress(progress.done, progress.target)}</Text>
                    </View>
                  );
                  if (goal.trackingType === "ACTION" && isCompleted) return (
                    <View style={[styles.completeHint,{backgroundColor:"#E5F3E9"}]}>
                      <Ionicons name="checkmark-circle" color="#18754C" size={17}/>
                      <Text style={styles.completeHintText}>Ação registrada como concluída</Text>
                    </View>
                  );
                  return null;
                })()}
                {detailId===goal.id ? <View style={styles.goalDetails}>
                {view==="active" && <GoalEvolution goal={goal} palette={palette}/>}
                {dailyGoal ? (
                  <View style={[styles.qualitativeInfo,{backgroundColor:palette.faint}]}><Ionicons name="calendar-outline" size={19} color={palette.strong}/><Text style={styles.qualitativeText}>{goal.trackingType==="FREQUENCY"?`Meta de ${timesPerWeek(goal.frequencyTarget ?? 0)}, com check-in.`:goal.trackingType==="ACTION"?"Acompanhamento de uma ação pontual.":goal.trackingType==="BEHAVIORAL"?"Registro de tentativas e oportunidades.":"Acompanhamento diário (meta antiga em dias)."}</Text></View>
                ) : measuredGoal ? (
                  <View style={styles.goalMetrics}>
                    {goal.baseline !== null ? <View style={styles.metric}><Text style={styles.metricLabel}>Referência inicial</Text><Text style={styles.metricValue}>{formatValue(goal.baseline)} {goal.unit}</Text></View> : null}
                    {goal.target !== null ? <View style={styles.metric}><Text style={styles.metricLabel}>Valor combinado</Text><Text style={styles.metricValue}>{formatValue(goal.target)} {goal.unit}</Text></View> : null}
                  </View>
                ) : (
                  <View style={[styles.qualitativeInfo, { backgroundColor: palette.faint }]}>
                    <Ionicons name="leaf-outline" size={19} color={palette.strong} />
                    <Text style={styles.qualitativeText}>Este objetivo não possui uma medida numérica combinada. Você pode registrar suas experiências sem utilizar uma escala numérica.</Text>
                  </View>
                )}
                {measuredGoal && current && "value" in current && (isActive || isCompleted) ? (
                  <View style={[styles.lastMeasurement, { backgroundColor: palette.faint }]}>
                    <Ionicons name="stats-chart-outline" size={18} color={palette.strong} />
                    <Text style={styles.lastText}>Último valor: <Text style={styles.lastStrong}>{formatValue(current.value)} {goal.unit}</Text> · {formatDate(current.createdAt)}</Text>
                  </View>
                ) : null}
                {qualitativeGoal && current && "kind" in current && current.kind==="QUALITATIVE" && (isActive || isCompleted) ? (
                  <View style={[styles.lastMeasurement, { backgroundColor: palette.faint }]}>
                    <Ionicons name="chatbubble-ellipses-outline" size={18} color={palette.strong} />
                    <Text style={styles.lastText} numberOfLines={3}>Última experiência: {current.outcome === "PRACTICED" ? "Consegui praticar" : current.outcome === "DIFFICULT" ? "Tive dificuldades" : "Não consegui hoje"} · {formatDate(current.createdAt)}{current.note ? ` · ${current.note}` : ""}</Text>
                  </View>
                ) : null}
                {!!goal.guidance && <Text style={styles.qualitativeExplanation}>{goal.guidance}</Text>}
                {isProposed ? (
                  <View style={styles.consentArea}>
                    <Text style={styles.consentText}>{measuredGoal
                      ? "Ao aceitar, os valores que você registrar nesta meta serão compartilhados com sua psicóloga vinculada. Você poderá retirar esse compartilhamento."
                      : "Ao aceitar, esta meta ficará disponível no seu acompanhamento com a psicóloga vinculada. Você poderá retirar o compartilhamento quando desejar."}</Text>
                    <View style={styles.actionRow}>
                      <Pressable accessibilityRole="button" disabled={isBusy} onPress={() => Alert.alert("Aceitar esta meta?", measuredGoal
                        ? "As medidas registradas serão compartilhadas com sua psicóloga vinculada."
                        : "A meta e as experiências registradas serão compartilhadas com sua psicóloga vinculada após seu aceite.", [{ text: "Cancelar", style: "cancel" }, { text: "Aceitar", onPress: () => void changeStatus(goal, "ACTIVE") }])} style={[styles.actionPrimary, { backgroundColor: palette.strong }, isBusy && styles.disabled]}><Text style={styles.actionPrimaryText}>Aceitar meta</Text></Pressable>
                      <Pressable accessibilityRole="button" disabled={isBusy} onPress={() => Alert.alert("Recusar meta?", "A meta ficará registrada como recusada.", [{ text: "Cancelar", style: "cancel" }, { text: "Recusar", style: "destructive", onPress: () => void changeStatus(goal, "DECLINED") }])} style={[styles.actionSecondary, { borderColor: palette.border }, isBusy && styles.disabled]}><Text style={[styles.actionSecondaryText, { color: palette.strong }]}>Recusar</Text></Pressable>
                    </View>
                  </View>
                ) : null}
                {isActive ? (
                  <View style={styles.activeArea}>
                    {dailyGoal ? <GoalDailyCheckin key={goal.id} goal={goal} palette={palette} disabled={isBusy} onSaved={load}/> : !measuredGoal ? qualitativeGoal ? (
                      <View style={styles.qualitativeFollowUp}>
                        <Text style={styles.qualitativeHeading}>Como foi sua experiência?</Text>
                        {([['PRACTICED', 'Consegui praticar'], ['DIFFICULT', 'Tive dificuldades'], ['NOT_TODAY', 'Não consegui hoje']] as const).map(([value,label])=>(
                          <Pressable key={value} accessibilityRole="radio" accessibilityState={{selected:qualitativeOutcome===value && expanded}} onPress={()=>{if (editingId !== goal.id) setQualitativeNote("");setEditingId(goal.id);setQualitativeOutcome(value);}} style={[styles.actionSecondary,{borderColor:qualitativeOutcome===value&&expanded?palette.strong:palette.border,backgroundColor:qualitativeOutcome===value&&expanded?palette.faint:colors.surface}]}>
                            <Text style={[styles.actionSecondaryText,{color:palette.strong}]}>{label}</Text>
                          </Pressable>
                        ))}
                        {expanded && qualitativeOutcome ? <>
                          <Text style={styles.measureLabel}>Como foi? (opcional)</Text>
                          <TextInput multiline textAlignVertical="top" accessibilityLabel="Reflexão sobre sua experiência" value={qualitativeNote} onChangeText={setQualitativeNote} maxLength={500} placeholder="Escreva se desejar…" placeholderTextColor={colors.textSubtle} style={[styles.measureInput,{height:94,borderColor:palette.border}]} />
                          <View style={styles.actionRow}>
                            <Pressable accessibilityRole="button" disabled={isBusy} onPress={()=>void saveQualitative(goal)} style={[styles.actionPrimary,{backgroundColor:palette.strong},isBusy&&styles.disabled]}><Text style={styles.actionPrimaryText}>Salvar experiência</Text></Pressable>
                            <Pressable accessibilityRole="button" onPress={()=>{setEditingId(null);setQualitativeOutcome(null);setQualitativeNote("");}} style={[styles.actionSecondary,{borderColor:palette.border}]}><Text style={[styles.actionSecondaryText,{color:palette.strong}]}>Cancelar</Text></Pressable>
                          </View>
                        </> : null}
                      </View>
                    ) : <Text style={styles.qualitativeExplanation}>Esta meta não possui uma medida quantitativa combinada. Converse com sua psicóloga sobre como acompanhar a experiência.</Text> : expanded ? (
                      <View style={styles.measureForm}>
                        <Text style={styles.measureLabel}>Registrar medida ({goal.unit})</Text>
                        <TextInput accessibilityLabel={`Medida observada em ${goal.unit} para ${goal.title}`} value={draft} onChangeText={setDraft} placeholder={`Valor em ${goal.unit}`} placeholderTextColor={colors.textSubtle} keyboardType="numbers-and-punctuation" autoCorrect={false} maxLength={22} style={[styles.measureInput, { borderColor: palette.border }]} />
                        <Text style={styles.measureHint}>Use a mesma unidade combinada. Sem interpretações automáticas.</Text>
                        <View style={styles.actionRow}>
                          <Pressable accessibilityRole="button" disabled={!valid || isBusy} onPress={() => void saveObservation(goal)} style={[styles.actionPrimary, { backgroundColor: palette.strong }, (!valid || isBusy) && styles.disabled]}><Text style={styles.actionPrimaryText}>Salvar valor</Text></Pressable>
                          <Pressable accessibilityRole="button" onPress={() => { setEditingId(null); setDraft(""); }} style={[styles.actionSecondary, { borderColor: palette.border }]}><Text style={[styles.actionSecondaryText, { color: palette.strong }]}>Cancelar</Text></Pressable>
                        </View>
                      </View>
                    ) : (
                      <Pressable accessibilityRole="button" onPress={() => { setDraft(""); setEditingId(goal.id); }} style={[styles.observeButton, { backgroundColor: palette.strong }]}><Ionicons name="add" size={18} color={colors.textOnAction} /><Text style={styles.actionPrimaryText}>Registrar observação</Text></Pressable>
                    )}
                    <Pressable accessibilityRole="button" disabled={isBusy} onPress={() => Alert.alert("Retirar compartilhamento?", "Os registros anteriores não serão apagados. Você deixará de compartilhar novas observações desta meta.", [{ text: "Cancelar", style: "cancel" }, { text: "Retirar", style: "destructive", onPress: () => void changeStatus(goal, "WITHDRAWN") }])} style={styles.withdrawButton}><Text style={styles.withdrawText}>Retirar compartilhamento</Text></Pressable>
                  </View>
                ) : null}
                {isCompleted ? (
                  <Pressable accessibilityRole="button" disabled={isBusy} onPress={() => Alert.alert("Retirar compartilhamento?", "Seus registros anteriores serão preservados. O compartilhamento desta meta será retirado.", [{ text: "Cancelar", style: "cancel" }, { text: "Retirar", style: "destructive", onPress: () => void changeStatus(goal, "WITHDRAWN") }])} style={styles.withdrawButton}><Text style={styles.withdrawText}>Retirar compartilhamento</Text></Pressable>
                ) : null}
                </View> : null}
              </View>
            );
          })}
          {error ? (
            <View style={styles.inlineError}>
              <Text accessibilityRole="alert" style={styles.inlineErrorText}>{error}</Text>
              <Pressable accessibilityRole="button" onPress={() => void load()}><Text style={[styles.outlineButtonText, { color: palette.strong }]}>Atualizar metas</Text></Pressable>
            </View>
          ) : null}

        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", gap: 7, marginTop: 2, marginBottom: 7 },
  tab: { borderWidth: 1, borderRadius: 999, minHeight: 44, paddingHorizontal: 9, flex: 0.9, justifyContent: "center", alignItems: "center" },
  tabWide: { flex: 1.85 },
  tabText: { fontSize: 11.5, fontWeight: "800", textAlign: "center", lineHeight: 15.5 },
  emptyFilter: {backgroundColor:"#F8FAF8",borderWidth:1,borderColor:colors.border,borderRadius:16,padding:18,flexDirection:"row",alignItems:"center",gap:12},
  filterEmptyText:{flex:1,fontSize:13,lineHeight:20,color:colors.textMuted},
  section: { gap: 14 }, sectionTop: { flexDirection: "row", alignItems: "center", gap: 12 }, sectionGlyph: { height: 46, width: 46, borderRadius: 14, alignItems: "center", justifyContent: "center" }, sectionTitleWrap: { flex: 1, gap: 2 },
  sectionTitle: { color: colors.text, fontSize: 21, fontWeight: "800", letterSpacing: -0.4, lineHeight:27 }, sectionSubtitle: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  loadingBox: { borderWidth: 1, borderRadius: radius.lg, padding: 22, gap: 10, alignItems: "center" }, caption: { color: colors.textMuted, fontSize: 13, lineHeight: 19, textAlign: "center" },
  emptyBox: { minHeight: 132, borderWidth: 1, borderRadius: radius.lg, padding: 19, gap: 10, alignItems: "center", justifyContent: "center" }, emptyTitle: { color: colors.text, fontWeight: "700", fontSize: 14, textAlign: "center" },
  outlineButton: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 16, minHeight: 39, justifyContent: "center" }, outlineButtonText: { fontWeight: "700", fontSize: 13 },
  summary: { paddingHorizontal: 15, paddingVertical: 15, borderWidth: 1, borderRadius: 17, flexDirection: "row", alignItems: "center", gap: 12 },
  summaryCopy: { flex: 1, gap: 4 },
  summaryMetric: { fontSize: 13, fontWeight: "800" }, summarySecondary: { color: colors.textMuted, fontSize: 12, lineHeight:18 },
  goalCard: { padding: 16, borderWidth: 1, borderRadius: 25, backgroundColor: colors.surface, gap: 12,
    shadowColor: "#162822", shadowOpacity: .045, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 1 },
  goalHeading: { flexDirection: "row", alignItems: "center", gap: 11, minHeight: 54 },
  goalHeadingCopy: { flex: 1, minWidth: 0, alignItems: "flex-start", gap: 5 },
  chevronBadge: { width: 36, height: 36, borderRadius: 18, justifyContent: "center", alignItems: "center" },
  goalDetails: { gap: 13, borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 14 },
  progressArea: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 2, paddingTop: 3 },
  progressTrack: { flex: 1, height: 8, backgroundColor: "#F0E9EE", borderRadius: 999, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 999 },
  progressCount: { color: colors.textMuted, fontSize: 12, fontWeight: "700", minWidth: 46, textAlign: "right" },
  completeHint: { flexDirection: "row", alignSelf: "flex-start", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  completeHintText: { fontSize: 12, fontWeight: "700", color: "#18754C" },
  goalSmallIcon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  goalTitle: { color: colors.text, fontWeight: "800", fontSize: 17, lineHeight: 23, letterSpacing:-0.25 },
  statusPill: { borderRadius: radius.pill, paddingVertical: 5, paddingHorizontal: 11, alignSelf: "flex-start" },
  statusText: { fontSize: 11, fontWeight: "700" },
  goalPurpose: { gap: 5, paddingHorizontal: 2 }, goalPurposeLabel: { color: colors.textSubtle, fontSize: 11.5, fontWeight: "700" },
  goalMeasurement: { color: colors.text, fontSize: 13.5, lineHeight: 20 },
  qualitativeInfo: { borderRadius: 14, padding: 12, flexDirection: "row", alignItems: "flex-start", gap: 10 },
  qualitativeText: { flex: 1, color: colors.textMuted, fontSize: 12, lineHeight: 19 },
  qualitativeFollowUp: { gap: 8, paddingVertical: 5 },
  qualitativeHeading: { fontSize: 15, fontWeight: "800", color: colors.text },
  qualitativeExplanation: { fontSize: 13, lineHeight: 20, color: colors.textMuted },
  goalMetrics: { flexDirection: "row", flexWrap:"wrap",gap:12,borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: 14 }, metric: { flex: 1, gap: 4, minWidth: 95 }, metricLabel: { color: colors.textSubtle, fontSize: 11 }, metricValue: { color: colors.text, fontSize: 13, fontWeight: "700" },
  lastMeasurement: { padding: 11, flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 13 }, lastText: { flex: 1, color: colors.textMuted, fontSize: 12, lineHeight: 18 }, lastStrong: { color: colors.text, fontWeight: "700" },
  consentArea: { gap: 11 }, consentText: { color: colors.textMuted, fontSize: 12, lineHeight: 19 }, actionRow: { flexDirection: "row", gap: 10, flexWrap: "wrap",alignItems:"stretch" }, actionPrimary: { paddingHorizontal: 17, minHeight: 49, alignItems: "center", justifyContent: "center", borderRadius: 13,flexGrow:1 }, actionPrimaryText: { color: colors.textOnAction, fontSize: 13, fontWeight: "700" },
  actionSecondary: { borderWidth: 1, paddingHorizontal: 17, minHeight: 49, alignItems: "center", justifyContent: "center", borderRadius: 999,flexGrow:1 }, actionSecondaryText: { fontSize: 13, fontWeight: "700" }, activeArea: { gap: 14, paddingTop: 6 },
  observeButton: { minHeight: 48, borderRadius: 999, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }, withdrawButton: { minHeight: 39, alignItems: "center", justifyContent: "center" }, withdrawText: { color: colors.textMuted, textDecorationLine: "underline", fontSize: 12, fontWeight: "600" },
  measureForm: { gap: 9 }, measureLabel: { fontSize: 13, fontWeight: "700", color: colors.text }, measureInput: { backgroundColor: colors.surface, borderWidth: 1, borderRadius: 14, paddingHorizontal: 15, minHeight: 52, color: colors.text, fontSize: 16 },
  inlineError: { gap: 7, borderRadius: 12, backgroundColor: colors.dangerSoft, padding: 12 }, inlineErrorText: { fontSize: 12, lineHeight: 18, color: colors.danger },
  measureHint: { color: colors.textMuted, fontSize: 11, lineHeight: 16 }, footnote: { color: colors.textSubtle, fontSize: 11, lineHeight: 18, paddingHorizontal: 6 }, disabled: { opacity: 0.4 },
});
