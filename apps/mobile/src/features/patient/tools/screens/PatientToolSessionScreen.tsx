import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Animated, Easing, Image, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter, useNavigation } from "expo-router";
import { SerialMutations, afterConfirmedSave } from "@/lib/serial-mutations";
import { api, ApiError } from "@/lib/api";
import { idempotencyKey } from "@/lib/id";
import { initialValues, visibleSteps as applicableSteps, mutation, stepValid, reconcile, previewRows, configuredTitle, patientDescription, timerSettings, markerLabel, formatAnswer, canReview, type Values as ToolValues, type ToolStep } from "@/features/tools/model/tool-runtime";
import { usePreventRemove } from "expo-router/react-navigation";
import type { Emotion, ToolSession } from "@/lib/types";
import { Button, Card, ErrorText, Loading, Screen, TextButton, uiStyles } from "@/shared/ui";
import { PatientEditorialSpaceHeader } from "@/features/professional-space/components/PatientEditorialSpaceHeader";
import { LibraryToolIcon } from "@/features/tools/components/LibraryToolIcon";
import { BodyMap, ToolFieldEditor, ToolTimer } from "@/features/tools/components/ToolField";
import { ToolFeedbackSheet } from "@/features/tools/components/ToolFeedbackSheet";
import { colors, radius, spacing } from "@/theme/tokens";
import { hapticSelection, hapticSuccess } from "@/lib/haptics";
import { useProfessionalSpace } from "@/providers/professional-space-provider";

function phaseLabel(phase: string) {
  if (phase === "MAIN") return "Atividade";
  if (phase === "PLAN") return "Plano";
  if (phase === "REVIEW") return "Revisão";
  if (phase === "CREATE") return "Criar cartão";
  if (phase === "USE") return "Usar cartão";
  return phase;
}

/** Imagens locais usadas também nos cards; fallback para o ícone existente.
 * Nunca aceita URL ou imagem de conteúdo clínico enviado pelo usuário.
 * Os códigos são apenas identificadores visuais; permissões continuam na API.
 */
const SESSION_ART = {
  "SG-001": require("../../../../../assets/tool-illustrations/respiracao_guiada.png"),
  "SG-002": require("../../../../../assets/tool-illustrations/grounding_54321.png"),
  "SG-003": require("../../../../../assets/tool-illustrations/atencao_plena.png"),
  "SG-004": require("../../../../../assets/tool-illustrations/escaneamento_corporal.png"),
  "SG-005": require("../../../../../assets/tool-illustrations/pausa_consciente.png"),
  "TCC-001": require("../../../../../assets/tool-illustrations/registro_pensamento.png"),
} as const;

/** CTA exclusivo da execução: não altera botões de outras telas.
 * A cor vem sempre dos tokens aprovados do espaço profissional.
 */
function SessionPillButton({ children, onPress, disabled, accent, secondary = false }: {
  children: string;
  onPress(): void;
  disabled?: boolean;
  accent: string;
  secondary?: boolean;
}) {
  return <Pressable
    accessibilityRole="button"
    accessibilityState={{ disabled: Boolean(disabled) }}
    disabled={disabled}
    onPress={onPress}
    style={({ pressed }) => [
      styles.pillButton,
      { backgroundColor: secondary ? colors.surface : accent },
      secondary ? { borderWidth: 1, borderColor: accent } : null,
      pressed ? styles.pillPressed : null,
      disabled ? styles.pillDisabled : null,
    ]}
  >
    <Text style={[styles.pillButtonText, secondary ? { color: accent } : null]}>{children}</Text>
  </Pressable>;
}

const valuesFromSession = initialValues;
function ReadOnlyPreview({ step, session, values, emotions }: { step: ToolStep; session: ToolSession; values: ToolValues; emotions: Emotion[] }) {
  const rows = previewRows(step, session.definition, values, session.artifactContent);
  if (step.type === "transform_preview") return <View style={styles.preview}><Text style={styles.previewValue}>{String(step.config.prefix || "")}{rows.map(r => String(r.value)).join(" ")}</Text></View>;
  return rows.length ? <View style={styles.preview}>{rows.map(row => <View key={row.key}><Text style={styles.previewKey}>{row.label}</Text><Text style={styles.previewValue}>{formatAnswer(session.definition.steps.find(s => s.key === row.key)?.config.answer || null, row.value, { ...session.configuration, ...(session.artifactContent || {}), ...values }, emotions)}</Text></View>)}</View> : null;
}

export default function ToolSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const navigation = useNavigation();
  const allowLeave = useRef(false);
  const { palette } = useProfessionalSpace();
  const [session, setSession] = useState<ToolSession | null>(null);
  const [emotions, setEmotions] = useState<Emotion[]>([]);
  const [historicalEmotions, setHistoricalEmotions] = useState<Emotion[]>([]);
  const [values, setValues] = useState<ToolValues>({});
  const valuesRef = useRef<ToolValues>({});
  const revisionRef = useRef(0);
  const phaseRef = useRef("MAIN");
  const savingRef = useRef(false);
  const queue = useRef(new SerialMutations());
  const sessionRef = useRef<ToolSession | null>(null);
  const actionRef = useRef(false);
  const [stepIndex, setStepIndex] = useState(0);
  const stepMotion = useRef(new Animated.Value(1)).current;
  const dirtyRef = useRef(false);
  const autosaveRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [feedback, setFeedback] = useState<"EASY" | "NEUTRAL" | "DIFFICULT" | "">("");
  const [feedbackComment, setFeedbackComment] = useState("");
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [abandonOpen, setAbandonOpen] = useState(false);
  const [abandonError, setAbandonError] = useState("");
  const [feedbackError, setFeedbackError] = useState("");

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true); setError("");
    try {
      const [loaded, emotionRows, historicalRows] = await Promise.all([api<ToolSession>(`/tool-sessions/${id}`), api<Emotion[]>("/emotions"), api<Emotion[]>("/emotions/history")]);
      const initial = valuesFromSession(loaded);
      sessionRef.current = loaded; setSession(loaded); setEmotions(emotionRows); setHistoricalEmotions(historicalRows); setValues(initial); valuesRef.current = initial; revisionRef.current = loaded.revision; phaseRef.current = loaded.phase; setLastSaved(loaded.lastSavedAt);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível carregar a atividade."); }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => { void load(); return () => { if (autosaveRef.current) clearTimeout(autosaveRef.current); }; }, [load]);
  useEffect(() => { valuesRef.current = values; }, [values]);

  const visibleSteps = useMemo(() => session ? applicableSteps(session.definition, values, session.configuration, phaseRef.current, session.sourceEmotionalRecordId, session.sourceContext?.status === "AVAILABLE") : [], [session, values]);
  const emotionById = useMemo(() => new Map(historicalEmotions.map((emotion) => [emotion.id, emotion.name])), [historicalEmotions]);

  const persist = useCallback(async (snapshot: ToolValues = valuesRef.current) => queue.current.run(async () => {
    const current = sessionRef.current;
    if (!current || current.status !== "IN_PROGRESS") return null;
    savingRef.current = true; setSaving(true);
    try {
      const saved = await api<ToolSession>(`/tool-sessions/${current.id}`, {
        method: "PATCH", headers: { "idempotency-key": idempotencyKey() },
        body: JSON.stringify({ revision: revisionRef.current, ...mutation(current.definition, snapshot, current.configuration, phaseRef.current, current.answers, current.sourceEmotionalRecordId, current.sourceContext?.status === "AVAILABLE", current.artifactContent || {}) }),
      });
      sessionRef.current = saved; revisionRef.current = saved.revision; phaseRef.current = saved.phase;
      setSession(saved); setLastSaved(saved.lastSavedAt); dirtyRef.current = valuesRef.current !== snapshot;
      return saved;
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 409 ? "Esta atividade foi alterada em outra sessão. Seu rascunho foi preservado." : cause instanceof ApiError && cause.status === 404 ? "Esta atividade antiga não permite mais salvar respostas. Use Encerrar para fechá-la sem perder o histórico já salvo." : cause instanceof Error ? cause.message : "Não foi possível salvar o progresso.");
      return null;
    } finally { savingRef.current = false; setSaving(false); }
  }), []);

  function changeValue(key: string, value: unknown) {
    setError(""); setMessage(""); dirtyRef.current = true;
    const current = sessionRef.current;
    const step = current?.definition.steps.find(s => s.key === key);
    const changed = { ...valuesRef.current, [key]: step && !step.required && value === "" ? undefined : value };
    const next = current ? reconcile(current.definition, changed, current.configuration, phaseRef.current, current.sourceEmotionalRecordId, current.sourceContext?.status === "AVAILABLE") : changed;
    valuesRef.current = next; setValues(next);
    if (autosaveRef.current) clearTimeout(autosaveRef.current);
    if (actionRef.current) return;
    autosaveRef.current = setTimeout(() => void persist(valuesRef.current), 1200);
  }

  async function changePhase(next: string) {
    if (!session || next === phaseRef.current || actionRef.current) return;
    if (next === "REVIEW" && (!canReview(session.definition, values, session.configuration) || !validatePending())) return;
    actionRef.current = true; setFinalizing(true);
    if (autosaveRef.current) clearTimeout(autosaveRef.current);
    setBusy(true); setError(""); setMessage("");
    try {
      await afterConfirmedSave(() => persist(valuesRef.current), () => dirtyRef.current, async saved => {
      const changed = await api<ToolSession>(`/tool-sessions/${session.id}`, {
        method: "PATCH", headers: { "idempotency-key": idempotencyKey() },
        body: JSON.stringify({ revision: revisionRef.current, ...mutation(saved.definition, valuesRef.current, saved.configuration, next, saved.answers, saved.sourceEmotionalRecordId, saved.sourceContext?.status === "AVAILABLE", saved.artifactContent || {}), phase: next }),
      });
      sessionRef.current = changed; revisionRef.current = changed.revision; phaseRef.current = changed.phase; setSession(changed); valuesRef.current = initialValues(changed); setValues(valuesRef.current); setStepIndex(0); stepMotion.setValue(1); setLastSaved(changed.lastSavedAt);
      });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível mudar de etapa."); }
    finally { actionRef.current = false; setBusy(false); setFinalizing(false); }
  }

  async function complete() {
    if (!session || actionRef.current || !validatePending()) return;
    actionRef.current = true;
    if (autosaveRef.current) clearTimeout(autosaveRef.current);
    setBusy(true); setError(""); setMessage("");
    try {
      const saved = await persist(valuesRef.current);
      if (!saved || dirtyRef.current) return;
      setFinalizing(true);
      const completed = await api<ToolSession>(`/tool-sessions/${session.id}/complete`, {
        method: "POST", headers: { "idempotency-key": idempotencyKey() }, body: JSON.stringify({ revision: revisionRef.current }),
      });
      sessionRef.current = completed; revisionRef.current = completed.revision; setSession(completed); setValues(valuesFromSession(completed)); valuesRef.current = valuesFromSession(completed); hapticSuccess(); setMessage("Atividade concluída."); setFeedback(""); setFeedbackComment(""); setFeedbackError(""); setFeedbackOpen(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível concluir a atividade."); }
    finally { actionRef.current = false; setBusy(false); setFinalizing(false); }
  }

  function abandon() {
    if (!session || actionRef.current || session.status !== "IN_PROGRESS") return;
    setAbandonError("");
    setAbandonOpen(true);
  }

  async function confirmAbandon() {
    const current = sessionRef.current;
    if (!current || current.status !== "IN_PROGRESS" || actionRef.current) return;
    actionRef.current = true;
    if (autosaveRef.current) clearTimeout(autosaveRef.current);
    autosaveRef.current = null;
    setBusy(true); setAbandonError("");
    try {
      // A failed autosave must not block closing an old session. Read the
      // revision inside the queue, after any in-flight save has finished.
      const closed = await queue.current.run(() => api<ToolSession>(`/tool-sessions/${current.id}`, {
        method: "PATCH", headers: { "idempotency-key": idempotencyKey() },
        body: JSON.stringify({ revision: revisionRef.current, answers: [], status: "ABANDONED" }),
      }));
      sessionRef.current = closed; revisionRef.current = closed.revision;
      dirtyRef.current = false; setSession(closed); setError(""); setAbandonOpen(false);
      hapticSuccess(); allowLeave.current = true;
      router.replace("/(patient)/(tabs)/tools");
    } catch (cause) {
      setAbandonError(cause instanceof ApiError && cause.status === 404
        ? "Não foi possível encerrar esta atividade antiga. Verifique se a API está executando a versão atualizada. Suas respostas salvas foram preservadas."
        : cause instanceof Error ? cause.message : "Não foi possível encerrar a atividade. Tente novamente.");
    } finally { actionRef.current = false; setBusy(false); }
  }

  function moveStep(next: number) {
    if (busy || saving) return;
    if (next > stepIndex && !validatePending(visibleSteps.slice(stepIndex, stepIndex + 1))) return;
    hapticSelection();
    Animated.timing(stepMotion, { toValue: 0, duration: 110, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => {
      setStepIndex(next);
      stepMotion.setValue(0);
      Animated.timing(stepMotion, { toValue: 1, duration: 230, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    });
  }

  function validatePending(steps = visibleSteps) {
    if (!session) return false;
    const pending = steps.find(s => s.config.answer && (s.required || values[s.key] !== undefined) && !stepValid(s, values[s.key], values, session.configuration, session.artifactContent || {}, new Set(emotions.map(e => e.id))));
    if (!pending) return true;
    const index = visibleSteps.findIndex(s => s.key === pending.key);
    if (index >= 0) setStepIndex(index);
    setError(`Revise a resposta de “${configuredTitle(session.definition, pending, session.configuration)}”. O rascunho pode ser salvo para continuar depois.`);
    return false;
  }
  function requestPhase(next: string) {
    if (next === "PLAN" && phaseRef.current === "REVIEW") Alert.alert("Ajustar plano?", "As respostas da revisão atual serão limpas ao salvar o ajuste.", [{ text:"Cancelar", style:"cancel" }, { text:"Ajustar plano", onPress:() => void changePhase(next) }]);
    else void changePhase(next);
  }
  async function leave() {
    if (actionRef.current) return;
    if (session?.status === "IN_PROGRESS" && !await persist()) return;
    if (dirtyRef.current) return;
    allowLeave.current = true; router.back();
  }
  usePreventRemove(!allowLeave.current && Boolean(session?.status === "IN_PROGRESS" && dirtyRef.current), ({ data }) => {
    if (!dirtyRef.current) { navigation.dispatch(data.action); return; }
    Alert.alert("Há alterações pendentes", "Salve o rascunho para retomar depois.", [
      { text:"Continuar", style:"cancel" },
      { text:"Sair sem salvar", style:"destructive", onPress:() => { if (autosaveRef.current) clearTimeout(autosaveRef.current); dirtyRef.current=false; allowLeave.current=true; navigation.dispatch(data.action); } },
      { text:"Salvar e sair", onPress:() => void (async () => { if (await persist() && !dirtyRef.current) { allowLeave.current=true; navigation.dispatch(data.action); } })() },
    ]);
  });

  async function sendFeedback() {
    if (!session || session.status !== "COMPLETED" || !feedback || busy || actionRef.current) return;
    actionRef.current = true;
    setBusy(true); setFeedbackError("");
    try {
      await api(`/tool-sessions/${session.id}/feedback`, {
        method: "PUT",
        body: JSON.stringify({
          rating: feedback,
          comment: session.definition.category === "SELF_GUIDED" ? null : feedbackComment.trim() || null,
        }),
      });
      // Volta apenas depois de a API confirmar o recebimento do feedback.
      hapticSuccess();
      setFeedbackOpen(false);
      allowLeave.current = true;
      router.replace("/(patient)/(tabs)/tools");
    } catch (cause) {
      // Mantém o modal, a escolha e o texto para tentar novamente.
      setFeedbackError(cause instanceof Error ? cause.message : "Não foi possível enviar o feedback.");
    } finally {
      actionRef.current = false;
      setBusy(false);
    }
  }

  function skipFeedback() {
    if (busy || actionRef.current) return;
    setFeedbackOpen(false);
    allowLeave.current = true;
    router.replace("/(patient)/(tabs)/tools");
  }

  if (loading) return <Loading />;
  if (!session) return <Screen><PatientEditorialSpaceHeader /><Button variant="secondary" onPress={() => router.back()}>Voltar</Button>{error ? <ErrorText message={error} /> : null}</Screen>;

  const context = { ...session.configuration, ...(session.artifactContent ?? {}), ...values };
  const editable = session.status === "IN_PROGRESS";
  const currentIndex = Math.min(stepIndex, Math.max(0, visibleSteps.length - 1));
  const phaseChoices = session.definition.rules.phases.filter((phase) => !["CREATE", "USE"].includes(phase) || phase === session.phase);

  const isLastStep = currentIndex >= visibleSteps.length - 1;
  const currentStep = visibleSteps[currentIndex];
  const progress = visibleSteps.length ? ((currentIndex + 1) / visibleSteps.length) * 100 : 0;

  return <Screen>
    <Modal visible={abandonOpen} transparent animationType="none" onRequestClose={() => { if (!busy) setAbandonOpen(false); }}>
      <View style={styles.confirmOverlay}>
        <View accessibilityViewIsModal style={styles.confirmCard}>
          <Text accessibilityRole="header" style={uiStyles.cardTitle}>Encerrar sem concluir?</Text>
          <Text style={styles.supportingText}>As respostas já salvas serão preservadas no histórico. Alterações ainda não salvas serão descartadas.</Text>
          {abandonError ? <ErrorText message={abandonError} /> : null}
          <SessionPillButton accent={palette.strong} disabled={busy} onPress={() => void confirmAbandon()}>{busy ? "Encerrando…" : "Encerrar atividade"}</SessionPillButton>
          <SessionPillButton secondary accent={palette.strong} disabled={busy} onPress={() => setAbandonOpen(false)}>Continuar atividade</SessionPillButton>
        </View>
      </View>
    </Modal>
    <PatientEditorialSpaceHeader />
    <View style={styles.headerRow}>
      <TextButton accentColor={palette.strong} onPress={() => void leave()}>← Voltar</TextButton>
      {editable ? <TextButton danger disabled={busy} onPress={abandon}>Encerrar</TextButton> : null}
    </View>

    <View style={styles.hero}>
      <View style={[styles.heroArtwork, { backgroundColor: palette.faint }]} accessible={false}>
        {SESSION_ART[session.definition.code as keyof typeof SESSION_ART] ? (
          <Image
            source={SESSION_ART[session.definition.code as keyof typeof SESSION_ART]}
            style={styles.heroIllustration}
            resizeMode="contain"
            accessible={false}
          />
        ) : (
          <LibraryToolIcon code={session.definition.code} color={palette.strong} background={palette.soft} size={112} />
        )}
      </View>
      <Text accessibilityRole="header" style={styles.title}>{session.definition.name}</Text>
      <Text style={styles.subtitle}>{session.definition.estimatedDuration}</Text>
    </View>

    {phaseChoices.length > 1 ? <View style={[styles.phases, { backgroundColor: palette.faint }]}>{phaseChoices.map((phase) => <Pressable key={phase} disabled={!editable || busy || (phase === "REVIEW" && !canReview(session.definition, values, session.configuration))} onPress={() => { hapticSelection(); requestPhase(phase); }} style={[styles.phase, phaseRef.current === phase && styles.phaseActive]}><Text style={[styles.phaseText, phaseRef.current === phase && styles.phaseTextActive, phaseRef.current === phase ? { color: palette.strong } : null]}>{phase === "PLAN" && session.phase === "REVIEW" ? "Ajustar plano" : phase === "REVIEW" ? "Registrar tentativa" : phaseLabel(phase)}</Text></Pressable>)}</View> : null}

    <View style={styles.progressBlock}>
      <View style={styles.progressTop}><Text style={styles.progressLabel}>Etapa {currentIndex + 1} de {visibleSteps.length}</Text>{editable ? <Text style={styles.saveStatus}>{saving ? "Salvando…" : dirtyRef.current ? "Rascunho pendente" : lastSaved ? "Salvo no servidor" : "Salvamento automático"}</Text> : null}</View>
      <View style={[styles.progressTrack, { backgroundColor: palette.soft }]} accessibilityLabel={`Progresso: etapa ${currentIndex + 1} de ${visibleSteps.length}`}><View style={[styles.progressFill, { width: `${progress}%` as `${number}%`, backgroundColor: palette.strong }]} /></View>
    </View>

    {session.definition.version === "1.0" && <Card muted><Text style={styles.supportingText}>Esta sessão usa a versão anterior da ferramenta. As respostas e escalas originais foram preservadas.</Text></Card>}
    {session.phase === "REVIEW" && <Card muted><Text style={uiStyles.cardTitle}>Plano salvo</Text>{session.definition.steps.filter(s => s.config.phase === "PLAN" && values[s.key] !== undefined).map(s => <View key={s.id}><Text style={styles.fieldLabel}>{s.title}</Text><Text style={styles.supportingText}>{formatAnswer(s.config.answer, values[s.key], { ...session.configuration, ...values }, historicalEmotions)}</Text></View>)}</Card>}
    {session.sourceContext?.status === "UNAVAILABLE" && <Card muted><Text style={styles.supportingText}>O registro de origem está indisponível. Na versão 1.1, preencha o contexto e a intensidade inicial desta prática separadamente.</Text></Card>}
    {session.definition.code === "GES-003" && <Card muted><Text style={styles.supportingText}>Você pode interromper esta reflexão sem produzir uma síntese. Observe o ambiente e retome o apoio combinado no acompanhamento.</Text></Card>}
    {session.customInstruction ? <Card muted><Text style={uiStyles.cardTitle}>Orientação do profissional</Text><Text style={styles.supportingText}>{session.customInstruction}</Text></Card> : null}
    {session.sourceContext?.status === "AVAILABLE" ? <Card muted><Text style={uiStyles.cardTitle}>Contexto do registro emocional</Text><Text style={styles.supportingText}>{emotionById.get(session.sourceContext.emotionId) ?? "Emoção registrada"} · intensidade {session.sourceContext.intensity}/5</Text>{session.sourceContext.context ? <Text style={styles.supportingText}>{session.sourceContext.context}</Text> : null}</Card> : null}
    {message ? <Text style={styles.success}>{message}</Text> : null}
    {error ? <ErrorText message={error} /> : null}

    {editable && currentStep ? <Animated.View style={[styles.stepCard, { borderColor: palette.border }, { opacity: stepMotion, transform: [{ translateY: stepMotion.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]} key={currentStep.id}>
      <View style={[styles.stepBadge, { backgroundColor: palette.faint }]}><Text style={[styles.stepEyebrow, { color: palette.strong }]}>ETAPA {currentIndex + 1}</Text></View>
      <Text style={styles.stepTitle}>{configuredTitle(session.definition, currentStep, session.configuration)}{currentStep.required && currentStep.config.answer ? " *" : ""}</Text>
      {patientDescription(currentStep) ? <Text style={styles.stepDescription}>{patientDescription(currentStep)}</Text> : null}
      {currentStep.type === "source_context" ? <Text style={styles.readOnly}>Esta etapa usa somente o contexto autorizado do registro emocional.</Text> : null}
      {timerSettings(currentStep, values, session.configuration).seconds.length > 0 ? <ToolTimer key={`${currentStep.id}:${timerSettings(currentStep, values, session.configuration).seconds.join(",")}`} {...timerSettings(currentStep, values, session.configuration)} disabled={!editable || finalizing} /> : null}
      <ReadOnlyPreview step={currentStep} session={session} values={values} emotions={historicalEmotions} />
      {currentStep.config.answer ? currentStep.config.repeatBy && Array.isArray(values[currentStep.config.repeatBy]) ? <View style={styles.stack}>{(values[currentStep.config.repeatBy] as unknown[]).map((marker, index) => {
        const row = marker && typeof marker === "object" ? marker as Record<string, unknown> : null;
        const markerId = typeof marker === "string" ? marker : String(row?.id ?? index);
        const caption = markerLabel(marker, index);
        const mapped = values[currentStep.key] && typeof values[currentStep.key] === "object" && !Array.isArray(values[currentStep.key]) ? values[currentStep.key] as Record<string, unknown> : {};
        return <View key={markerId} style={styles.stack}><Text style={styles.fieldLabel}>{caption}</Text><ToolFieldEditor field={currentStep.config.answer!} value={mapped[markerId]} emotions={emotions} context={context} disabled={!editable || finalizing} onChange={(value) => { const next = { ...mapped, [markerId]: value }; if (value === undefined || (!currentStep.required && value === "")) delete next[markerId]; changeValue(currentStep.key, next); }} /></View>;
      })}</View> : currentStep.type === "body_map" ? <BodyMap value={values[currentStep.key]} config={session.configuration} disabled={!editable || finalizing} onChange={value => changeValue(currentStep.key, value)} /> : <ToolFieldEditor field={currentStep.config.answer} value={values[currentStep.key]} emotions={emotions} context={context} disabled={!editable || finalizing} onChange={(value) => changeValue(currentStep.key, value)} /> : null}
    </Animated.View> : null}

    {editable ? <View style={styles.navigationRow}>
      {currentIndex > 0 ? <TextButton accentColor={palette.strong} disabled={busy || saving} onPress={() => moveStep(currentIndex - 1)}>← Anterior</TextButton> : <View />}
      <View style={styles.primaryAction}>
        {isLastStep ? session.phase === "PLAN" && canReview(session.definition, values, session.configuration) ? <View style={styles.stack}><SessionPillButton accent={palette.strong} disabled={busy || saving} onPress={() => void leave()}>Salvar plano e sair</SessionPillButton><SessionPillButton accent={palette.strong} secondary disabled={busy || saving} onPress={() => requestPhase("REVIEW")}>Registrar tentativa</SessionPillButton></View> : <SessionPillButton accent={palette.strong} disabled={busy || saving} onPress={() => void complete()}>{busy ? "Processando…" : "Concluir atividade"}</SessionPillButton> : <SessionPillButton accent={palette.strong} disabled={busy || saving} onPress={() => moveStep(currentIndex + 1)}>Continuar →</SessionPillButton>}
      </View>
    </View> : null}

    {editable && <View style={styles.saveFooter}><TextButton accentColor={palette.strong} disabled={busy || saving} onPress={() => void leave()}>Salvar rascunho e sair</TextButton></View>}

    {session.status === "COMPLETED" ? <Card>
      <Text style={uiStyles.cardTitle}>Prática concluída</Text>
      <Text style={styles.supportingText}>A pausa terminou. Perceba como você está e siga no seu ritmo.</Text>
      <SessionPillButton accent={palette.strong} disabled={busy} onPress={() => { setFeedbackError(""); setFeedbackOpen(true); }}>Como foi sua experiência?</SessionPillButton>
      <TextButton accentColor={palette.strong} disabled={busy} onPress={skipFeedback}>Voltar às Ferramentas</TextButton>
    </Card> : null}
    <ToolFeedbackSheet
      visible={feedbackOpen}
      rating={feedback}
      onRating={(rating) => { hapticSelection(); setFeedback(rating); setFeedbackError(""); }}
      comment={feedbackComment}
      onComment={setFeedbackComment}
      canComment={session.definition.category === "THERAPEUTIC"}
      saving={busy}
      error={feedbackError}
      accent={palette.strong}
      soft={palette.soft}
      onSubmit={() => void sendFeedback()}
      onSkip={skipFeedback}
    />
  </Screen>;
}

const styles = StyleSheet.create({
  confirmOverlay: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, backgroundColor: "rgba(15,31,25,.44)" },
  confirmCard: { width: "100%", maxWidth: 440, padding: 24, gap: 16, borderRadius: 20, backgroundColor: colors.surface },
  headerRow: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  hero: { gap: 6, paddingBottom: spacing.xs, alignItems: "center", paddingTop: spacing.xs },
  heroArtwork: { width: 140, height: 140, borderRadius: 30, alignItems: "center", justifyContent: "center", overflow: "hidden", marginBottom: 6 },
  heroIllustration: { width: 140, height: 140, borderRadius: 30 },
  title: { color: colors.text, fontSize: 28, lineHeight: 35, fontWeight: "700", letterSpacing: -0.7, textAlign: "center" },
  subtitle: { color: colors.textMuted, fontSize: 14, lineHeight: 21, textAlign: "center" },
  pillButton: { borderRadius: radius.pill, minHeight: 52, paddingHorizontal: spacing.lg, paddingVertical: 12, alignItems: "center", justifyContent: "center" },
  pillButtonText: { color: colors.surface, fontSize: 15, lineHeight: 21, fontWeight: "700", textAlign: "center" },
  pillPressed: { opacity: 0.87 },
  pillDisabled: { opacity: 0.46 },
  saveFooter: { alignItems: "center", paddingVertical: spacing.sm },
  phases: { flexDirection: "row", gap: 4, padding: 4, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted },
  phase: { flex: 1, paddingVertical: 9, borderRadius: radius.pill, alignItems: "center" },
  phaseActive: { backgroundColor: colors.surface },
  phaseText: { color: colors.textMuted, fontSize: 11, fontWeight: "700" },
  phaseTextActive: { color: colors.primary },
  progressBlock: { gap: spacing.xs },
  progressTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.sm },
  progressLabel: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  progressTrack: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: radius.pill, backgroundColor: colors.primary },
  readOnly: { color: colors.textMuted, fontSize: 12, fontStyle: "italic" },
  success: { color: colors.positive, fontSize: 14, fontWeight: "600" },
  saveStatus: { color: colors.textSubtle, fontSize: 11, fontWeight: "600" },
  supportingText: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  stepCard: { gap: spacing.md, borderRadius: radius.xl, padding: spacing.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, shadowColor: colors.text, shadowOpacity: 0.045, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 2 },
  stepBadge: { alignSelf: "flex-start", paddingVertical: 7, paddingHorizontal: 13, borderRadius: radius.pill },
  stepEyebrow: { color: colors.primary, fontSize: 11, fontWeight: "800", letterSpacing: 0.7 },
  stepTitle: { color: colors.text, fontSize: 22, lineHeight: 28, fontWeight: "700", letterSpacing: -0.45 },
  stepDescription: { color: colors.textMuted, fontSize: 14, lineHeight: 21 },
  navigationRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md, paddingTop: spacing.xs },
  primaryAction: { minWidth: 180, flex: 1 },
  stack: { gap: spacing.sm },
  fieldLabel: { color: colors.text, fontSize: 14, fontWeight: "700" },
  preview: { borderLeftWidth: 2, borderLeftColor: colors.primarySoft, paddingLeft: spacing.md, gap: spacing.sm },
  previewKey: { color: colors.textMuted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" },
  previewValue: { color: colors.text, fontSize: 14, lineHeight: 20 },
});
