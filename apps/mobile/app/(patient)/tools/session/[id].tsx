import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Animated, Easing, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SerialMutations, afterConfirmedSave } from "@/lib/serial-mutations";
import { api, ApiError } from "@/lib/api";
import { idempotencyKey } from "@/lib/id";
import { applicableSteps, displayValue, mutationAnswerPayload, type ToolValues } from "@/lib/tool-engine";
import type { Emotion, ToolSession, ToolStep } from "@/lib/types";
import { Button, Card, ErrorText, Loading, Screen, TextButton, uiStyles } from "@/components/ui";
import { PatientSpaceBar } from "@/components/professional-space-brand";
import { ToolFieldEditor, ToolTimer } from "@/components/tool-field";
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

function valuesFromSession(session: ToolSession): ToolValues {
  return Object.fromEntries(session.answers.map((answer) => [answer.key, answer.value]));
}

function ReadOnlyPreview({ step, values, artifact }: { step: ToolStep; values: ToolValues; artifact: Record<string, unknown> | null }) {
  const rows = (step.config.sourceKeys ?? []).map((key) => ({ key, value: values[key] ?? artifact?.[key] })).filter((row) => row.value !== undefined);
  if (step.type === "versioned_card" && artifact) return <View style={styles.preview}>{Object.entries(artifact).map(([key, value]) => <View key={key}><Text style={styles.previewKey}>{key}</Text><Text style={styles.previewValue}>{displayValue(value)}</Text></View>)}</View>;
  if (!rows.length) return null;
  return <View style={styles.preview}>{rows.map((row) => <View key={row.key}><Text style={styles.previewKey}>{row.key}</Text><Text style={styles.previewValue}>{displayValue(row.value)}</Text></View>)}</View>;
}

export default function ToolSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { palette } = useProfessionalSpace();
  const [session, setSession] = useState<ToolSession | null>(null);
  const [emotions, setEmotions] = useState<Emotion[]>([]);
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

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true); setError("");
    try {
      const [loaded, emotionRows] = await Promise.all([api<ToolSession>(`/tool-sessions/${id}`), api<Emotion[]>("/emotions")]);
      const initial = valuesFromSession(loaded);
      sessionRef.current = loaded; setSession(loaded); setEmotions(emotionRows); setValues(initial); valuesRef.current = initial; revisionRef.current = loaded.revision; phaseRef.current = loaded.phase; setLastSaved(loaded.lastSavedAt);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível carregar a atividade."); }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => { void load(); return () => { if (autosaveRef.current) clearTimeout(autosaveRef.current); }; }, [load]);
  useEffect(() => { valuesRef.current = values; }, [values]);

  const visibleSteps = useMemo(() => session ? applicableSteps(session.definition, values, session.configuration, phaseRef.current, session.sourceEmotionalRecordId) : [], [session, values]);
  const emotionById = useMemo(() => new Map(emotions.map((emotion) => [emotion.id, emotion.name])), [emotions]);

  const persist = useCallback(async (snapshot: ToolValues = valuesRef.current) => queue.current.run(async () => {
    const current = sessionRef.current;
    if (!current || current.status !== "IN_PROGRESS") return null;
    savingRef.current = true; setSaving(true);
    try {
      const saved = await api<ToolSession>(`/tool-sessions/${current.id}`, {
        method: "PATCH", headers: { "idempotency-key": idempotencyKey() },
        body: JSON.stringify({ revision: revisionRef.current, answers: mutationAnswerPayload(current.definition, snapshot, current.configuration, phaseRef.current, current.answers, current.sourceEmotionalRecordId) }),
      });
      sessionRef.current = saved; revisionRef.current = saved.revision; phaseRef.current = saved.phase;
      setSession(saved); setLastSaved(saved.lastSavedAt); dirtyRef.current = valuesRef.current !== snapshot;
      return saved;
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 409 ? "Esta atividade foi alterada em outra sessão. Seu rascunho foi preservado." : cause instanceof Error ? cause.message : "Não foi possível salvar o progresso.");
      return null;
    } finally { savingRef.current = false; setSaving(false); }
  }), []);

  function changeValue(key: string, value: unknown) {
    setError(""); setMessage(""); dirtyRef.current = true;
    const next = { ...valuesRef.current, [key]: value };
    valuesRef.current = next; setValues(next);
    if (autosaveRef.current) clearTimeout(autosaveRef.current);
    if (actionRef.current) return;
    autosaveRef.current = setTimeout(() => void persist(valuesRef.current), 1200);
  }

  async function changePhase(next: string) {
    if (!session || next === phaseRef.current || actionRef.current) return;
    actionRef.current = true;
    if (autosaveRef.current) clearTimeout(autosaveRef.current);
    setBusy(true); setError(""); setMessage("");
    try {
      await afterConfirmedSave(() => persist(valuesRef.current), () => dirtyRef.current, async saved => {
      const changed = await api<ToolSession>(`/tool-sessions/${session.id}`, {
        method: "PATCH", headers: { "idempotency-key": idempotencyKey() },
        body: JSON.stringify({ revision: revisionRef.current, answers: mutationAnswerPayload(saved.definition, valuesRef.current, saved.configuration, next, saved.answers, saved.sourceEmotionalRecordId), phase: next }),
      });
      sessionRef.current = changed; revisionRef.current = changed.revision; phaseRef.current = changed.phase; setSession(changed); setStepIndex(0); stepMotion.setValue(1); setLastSaved(changed.lastSavedAt);
      });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível mudar de etapa."); }
    finally { actionRef.current = false; setBusy(false); setFinalizing(false); }
  }

  async function complete() {
    if (!session || actionRef.current) return;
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
      sessionRef.current = completed; revisionRef.current = completed.revision; setSession(completed); setValues(valuesFromSession(completed)); valuesRef.current = valuesFromSession(completed); hapticSuccess(); setMessage("Atividade concluída.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível concluir a atividade."); }
    finally { actionRef.current = false; setBusy(false); setFinalizing(false); }
  }

  function abandon() {
    if (!session || actionRef.current) return;
    Alert.alert("Encerrar sem concluir?", "O progresso já salvo será preservado.", [
      { text: "Continuar atividade", style: "cancel" },
      { text: "Encerrar", style: "destructive", onPress: () => void (async () => {
        if (actionRef.current) return;
        actionRef.current = true;
        if (autosaveRef.current) clearTimeout(autosaveRef.current);
        setBusy(true); setError("");
        try {
          const saved = await persist(valuesRef.current);
          if (!saved || dirtyRef.current) return;
          setFinalizing(true);
          const closed = await api<ToolSession>(`/tool-sessions/${session.id}`, { method: "PATCH", headers: { "idempotency-key": idempotencyKey() }, body: JSON.stringify({ revision: revisionRef.current, answers: [], status: "ABANDONED" }) });
          sessionRef.current = closed; setSession(closed); revisionRef.current = closed.revision; setMessage("Atividade encerrada sem conclusão.");
        } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível encerrar."); }
        finally { actionRef.current = false; setBusy(false); setFinalizing(false); }
      })() },
    ]);
  }


  function moveStep(next: number) {
    if (busy || saving) return;
    hapticSelection();
    Animated.timing(stepMotion, { toValue: 0, duration: 110, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => {
      setStepIndex(next);
      stepMotion.setValue(0);
      Animated.timing(stepMotion, { toValue: 1, duration: 230, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    });
  }

  async function sendFeedback() {
    if (!session || !feedback || busy) return;
    setBusy(true); setError("");
    try {
      await api(`/tool-sessions/${session.id}/feedback`, { method: "PUT", body: JSON.stringify({ rating: feedback, comment: session.definition.category === "SELF_GUIDED" ? null : feedbackComment.trim() || null }) });
      setMessage("Feedback enviado.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível enviar o feedback."); }
    finally { actionRef.current = false; setBusy(false); setFinalizing(false); }
  }

  if (loading) return <Loading />;
  if (!session) return <Screen><PatientSpaceBar /><Button variant="secondary" onPress={() => router.back()}>Voltar</Button>{error ? <ErrorText message={error} /> : null}</Screen>;

  const context = { ...session.configuration, ...(session.artifactContent ?? {}), ...values };
  const editable = session.status === "IN_PROGRESS";
  const currentIndex = Math.min(stepIndex, Math.max(0, visibleSteps.length - 1));
  const phaseChoices = session.definition.rules.phases.filter((phase) => !["CREATE", "USE"].includes(phase) || phase === session.phase);

  const isLastStep = currentIndex >= visibleSteps.length - 1;
  const currentStep = visibleSteps[currentIndex];
  const progress = visibleSteps.length ? ((currentIndex + 1) / visibleSteps.length) * 100 : 0;

  return <Screen>
    <PatientSpaceBar />
    <View style={styles.headerRow}>
      <TextButton accentColor={palette.strong} onPress={() => router.back()}>← Voltar</TextButton>
      {editable ? <TextButton danger disabled={busy || saving} onPress={abandon}>Encerrar</TextButton> : null}
    </View>

    <View style={styles.hero}>
      <Text style={[styles.eyebrow, { color: palette.strong }]}>{session.definition.code}</Text>
      <Text style={styles.title}>{session.definition.name}</Text>
      <Text style={styles.subtitle}>{session.definition.estimatedDuration}</Text>
    </View>

    {phaseChoices.length > 1 ? <View style={[styles.phases, { backgroundColor: palette.faint }]}>{phaseChoices.map((phase) => <Pressable key={phase} disabled={!editable || busy} onPress={() => { hapticSelection(); void changePhase(phase); }} style={[styles.phase, phaseRef.current === phase && styles.phaseActive]}><Text style={[styles.phaseText, phaseRef.current === phase && styles.phaseTextActive, phaseRef.current === phase ? { color: palette.strong } : null]}>{phaseLabel(phase)}</Text></Pressable>)}</View> : null}

    <View style={styles.progressBlock}>
      <View style={styles.progressTop}><Text style={styles.progressLabel}>Etapa {currentIndex + 1} de {visibleSteps.length}</Text>{editable ? <Text style={styles.saveStatus}>{saving ? "Salvando…" : lastSaved ? "Salvo" : "Salvamento automático"}</Text> : null}</View>
      <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${progress}%` as `${number}%`, backgroundColor: palette.strong }]} /></View>
    </View>

    {session.customInstruction ? <Card muted><Text style={uiStyles.cardTitle}>Orientação do profissional</Text><Text style={styles.supportingText}>{session.customInstruction}</Text></Card> : null}
    {session.sourceContext?.status === "AVAILABLE" ? <Card muted><Text style={uiStyles.cardTitle}>Contexto do registro emocional</Text><Text style={styles.supportingText}>{emotionById.get(session.sourceContext.emotionId) ?? "Emoção registrada"} · intensidade {session.sourceContext.intensity}/5</Text>{session.sourceContext.context ? <Text style={styles.supportingText}>{session.sourceContext.context}</Text> : null}</Card> : null}
    {message ? <Text style={styles.success}>{message}</Text> : null}
    {error ? <ErrorText message={error} /> : null}

    {currentStep ? <Animated.View style={[styles.stepCard, { opacity: stepMotion, transform: [{ translateY: stepMotion.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]} key={currentStep.id}>
      <Text style={[styles.stepEyebrow, { color: palette.strong }]}>ETAPA {currentStep.order + 1}</Text>
      <Text style={styles.stepTitle}>{currentStep.title}{currentStep.required && currentStep.config.answer ? " *" : ""}</Text>
      {currentStep.description ? <Text style={styles.stepDescription}>{currentStep.description}</Text> : null}
      {currentStep.type === "source_context" ? <Text style={styles.readOnly}>Esta etapa usa somente o contexto autorizado do registro emocional.</Text> : null}
      {currentStep.config.timerSeconds?.length ? <ToolTimer seconds={currentStep.config.timerSeconds} guidance={`${currentStep.title} ${currentStep.description ?? ""}`} disabled={!editable || finalizing} /> : null}
      <ReadOnlyPreview step={currentStep} values={values} artifact={session.artifactContent} />
      {currentStep.config.answer ? currentStep.config.repeatBy && Array.isArray(values[currentStep.config.repeatBy]) ? <View style={styles.stack}>{(values[currentStep.config.repeatBy] as unknown[]).map((marker, index) => {
        const row = marker && typeof marker === "object" ? marker as Record<string, unknown> : null;
        const markerId = typeof marker === "string" ? marker : String(row?.id ?? index);
        const markerLabel = typeof marker === "string" ? marker : String(row?.label ?? row?.title ?? `Item ${index + 1}`);
        const mapped = values[currentStep.key] && typeof values[currentStep.key] === "object" && !Array.isArray(values[currentStep.key]) ? values[currentStep.key] as Record<string, unknown> : {};
        return <View key={markerId} style={styles.stack}><Text style={styles.fieldLabel}>{markerLabel}</Text><ToolFieldEditor field={currentStep.config.answer!} value={mapped[markerId]} emotions={emotions} context={context} disabled={!editable || finalizing} onChange={(value) => changeValue(currentStep.key, { ...mapped, [markerId]: value })} /></View>;
      })}</View> : <ToolFieldEditor field={currentStep.config.answer} value={values[currentStep.key]} emotions={emotions} context={context} disabled={!editable || finalizing} onChange={(value) => changeValue(currentStep.key, value)} /> : null}
    </Animated.View> : null}

    {editable ? <View style={styles.navigationRow}>
      {currentIndex > 0 ? <TextButton accentColor={palette.strong} disabled={busy || saving} onPress={() => moveStep(currentIndex - 1)}>← Anterior</TextButton> : <View />}
      <View style={styles.primaryAction}>
        {isLastStep ? <Button accentColor={palette.strong} disabled={busy || saving} onPress={() => void complete()}>{busy ? "Processando…" : "Concluir atividade"}</Button> : <Button accentColor={palette.strong} disabled={busy || saving} onPress={() => moveStep(currentIndex + 1)}>Continuar →</Button>}
      </View>
    </View> : null}

    {session.status === "COMPLETED" ? <Card>
      <Text style={uiStyles.cardTitle}>Como foi realizar esta atividade?</Text>
      <Text style={uiStyles.muted}>Esse feedback descreve sua experiência de uso e não é um score clínico.</Text>
      <View style={styles.feedback}>{(["EASY", "NEUTRAL", "DIFFICULT"] as const).map((rating) => <Pressable key={rating} onPress={() => { hapticSelection(); setFeedback(rating); }} style={[styles.feedbackOption, feedback === rating && styles.feedbackActive, feedback === rating ? { borderColor: palette.strong, backgroundColor: palette.soft } : null]}><Text style={[styles.feedbackText, feedback === rating && styles.feedbackTextActive, feedback === rating ? { color: palette.strong } : null]}>{rating === "EASY" ? "Fácil" : rating === "NEUTRAL" ? "Neutra" : "Difícil"}</Text></Pressable>)}</View>
      {session.definition.category === "THERAPEUTIC" ? <TextInput multiline value={feedbackComment} maxLength={500} onChangeText={setFeedbackComment} placeholder="Comentário opcional" placeholderTextColor={colors.textMuted} style={styles.comment} /> : null}
      <Button accentColor={palette.strong} disabled={!feedback || busy} onPress={() => void sendFeedback()}>{busy ? "Enviando…" : "Enviar feedback"}</Button>
    </Card> : null}
  </Screen>;
}

const styles = StyleSheet.create({
  headerRow: { minHeight: 38, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  hero: { gap: 3, paddingBottom: spacing.xs },
  title: { color: colors.text, fontSize: 27, lineHeight: 33, fontWeight: "700", letterSpacing: -0.7 },
  subtitle: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  eyebrow: { color: colors.primary, fontSize: 10, fontWeight: "800", letterSpacing: 1.1 },
  phases: { flexDirection: "row", gap: 4, padding: 4, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted },
  phase: { flex: 1, paddingVertical: 9, borderRadius: radius.pill, alignItems: "center" },
  phaseActive: { backgroundColor: colors.surface },
  phaseText: { color: colors.textMuted, fontSize: 11, fontWeight: "700" },
  phaseTextActive: { color: colors.primary },
  progressBlock: { gap: spacing.xs },
  progressTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.sm },
  progressLabel: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  progressTrack: { height: 4, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: radius.pill, backgroundColor: colors.primary },
  readOnly: { color: colors.textMuted, fontSize: 12, fontStyle: "italic" },
  success: { color: colors.positive, fontSize: 14, fontWeight: "600" },
  saveStatus: { color: colors.textSubtle, fontSize: 11, fontWeight: "600" },
  supportingText: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  stepCard: { gap: spacing.md, borderRadius: radius.lg, padding: spacing.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, shadowColor: colors.primary, shadowOpacity: 0.035, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 1 },
  stepEyebrow: { color: colors.primary, fontSize: 10, fontWeight: "800", letterSpacing: 1 },
  stepTitle: { color: colors.text, fontSize: 22, lineHeight: 28, fontWeight: "700", letterSpacing: -0.45 },
  stepDescription: { color: colors.textMuted, fontSize: 14, lineHeight: 21 },
  navigationRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md, paddingTop: spacing.xs },
  primaryAction: { minWidth: 180, flexShrink: 1 },
  stack: { gap: spacing.sm },
  fieldLabel: { color: colors.text, fontSize: 14, fontWeight: "700" },
  preview: { borderLeftWidth: 2, borderLeftColor: colors.primarySoft, paddingLeft: spacing.md, gap: spacing.sm },
  previewKey: { color: colors.textMuted, fontSize: 11, fontWeight: "700", textTransform: "uppercase" },
  previewValue: { color: colors.text, fontSize: 14, lineHeight: 20 },
  feedback: { flexDirection: "row", gap: spacing.sm },
  feedbackOption: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, backgroundColor: colors.surface },
  feedbackActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  feedbackText: { color: colors.text, fontSize: 13, fontWeight: "600" },
  feedbackTextActive: { color: colors.primary },
  comment: { minHeight: 100, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, padding: 12, color: colors.text, textAlignVertical: "top", backgroundColor: colors.surface },
});
