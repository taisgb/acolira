import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { formatAnswer, fieldLabel } from "@/features/tools/model/tool-runtime";
import { dateTime, sessionStatus } from "@/features/professional/model/psychologist";
import type { Emotion, ToolSession } from "@/lib/types";
import { useProfessionalVisualTheme } from "@/features/professional-space/model/use-professional-visual-theme";
import { ThemePending } from "@/features/professional/patients/components/PatientSubscreen";
import { Button, Empty, ErrorText, Loading, Screen, Subtitle, Title } from "@/shared/ui";
import { colors, radius, spacing } from "@/theme/tokens";

// minHeight 34 + 5 + 5 = 44 pt de área de toque, sem mudar o desenho.
const BACK_HIT_SLOP = { top: 5, bottom: 5, left: 8, right: 8 } as const;
const FEEDBACK_LABELS = { USEFUL: "Útil", PARTIALLY_USEFUL: "Parcialmente útil", NOT_USEFUL: "Não útil" } as const;

export default function ProfessionalToolSession() {
  const { sessionId } = useLocalSearchParams<{ id: string; sessionId: string }>();
  const router = useRouter();
  const theme = useProfessionalVisualTheme();
  const [session, setSession] = useState<ToolSession | null>(null);
  const [emotions, setEmotions] = useState<Emotion[]>([]);
  const [feedback, setFeedback] = useState<"USEFUL" | "PARTIALLY_USEFUL" | "NOT_USEFUL" | "">("");
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!sessionId) return;
    setLoading(true); setError("");
    try {
      const [row, emotionRows] = await Promise.all([
        api<ToolSession>(`/tool-sessions/${sessionId}`),
        api<Emotion[]>("/emotions/history"),
      ]);
      setSession(row); setEmotions(emotionRows);
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar a atividade."); }
    finally { setLoading(false); }
  }, [sessionId]);

  useEffect(() => { void load(); }, [load]);
  const emotionById = useMemo(() => new Map(emotions.map((emotion) => [emotion.id, emotion.name])), [emotions]);

  async function sendFeedback() {
    if (!session || !feedback) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await api(`/tool-sessions/${session.id}/feedback`, { method: "PUT", body: JSON.stringify({ rating: feedback, comment: comment.trim() || null }) });
      setMessage("Feedback profissional registrado.");
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível enviar o feedback."); }
    finally { setBusy(false); }
  }

  // Sem tema confirmado não há cor a exibir (evita flash institucional em espaços personalizados).
  if (!theme.ready) return <ThemePending />;
  if (loading) return <Loading color={theme.ready ? theme.strong : undefined} />;
  if (!session) return <Screen><Pressable accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={BACK_HIT_SLOP} onPress={() => router.back()} style={styles.back}><Ionicons name="chevron-back" size={18} color={theme.strong} /><Text style={[styles.backText, { color: theme.strong }]}>Voltar</Text></Pressable>{error ? <ErrorText message={error} /> : null}</Screen>;

  return (
    <Screen>
      <Pressable accessibilityRole="button" accessibilityLabel="Voltar para ferramentas" hitSlop={BACK_HIT_SLOP} onPress={() => router.back()} style={styles.back}><Ionicons name="chevron-back" size={18} color={theme.strong} /><Text style={[styles.backText, { color: theme.strong }]}>Ferramentas</Text></Pressable>
      <Text style={[styles.eyebrow, { color: theme.strong }]}>{session.definition.code}</Text>
      <Title>{session.definition.name}</Title>
      <Subtitle>{sessionStatus(session.status)} · iniciada em {dateTime(session.startedAt)}</Subtitle>
      {error ? <ErrorText message={error} /> : null}
      {message ? <View style={styles.success}><Ionicons name="checkmark-circle-outline" size={18} color={colors.positive} /><Text style={styles.successText}>{message}</Text></View> : null}

      {session.customInstruction ? <View style={styles.card}><View style={styles.cardHeading}><Ionicons name="chatbox-ellipses-outline" size={19} color={theme.strong} /><Text style={styles.cardTitle}>Orientação registrada</Text></View><Text style={styles.body}>{session.customInstruction}</Text></View> : null}

      {session.sourceContext?.status === "AVAILABLE" ? <View style={styles.card}><View style={styles.cardHeading}><Ionicons name="link-outline" size={19} color={theme.strong} /><Text style={styles.cardTitle}>Contexto de origem</Text></View><Text style={styles.body}>{emotionById.get(session.sourceContext.emotionId) ?? "Emoção"} · intensidade {session.sourceContext.intensity}/5</Text>{session.sourceContext.context ? <Text style={styles.bodyMuted}>{session.sourceContext.context}</Text> : null}<Text style={styles.footnote}>Somente leitura; o registro emocional de origem não é alterado.</Text></View> : null}

      <View style={styles.card}>
        <View style={styles.cardHeading}><Ionicons name="document-text-outline" size={19} color={theme.strong} /><Text style={styles.cardTitle}>Respostas autorizadas</Text></View>
        {session.answers.length === 0 ? <Empty title="Nenhuma resposta disponível" description="As respostas autorizadas aparecerão aqui durante ou após a atividade." /> : session.answers.map((answer) => (
          <View key={answer.stepId} style={styles.answer}><Text style={styles.answerKey}>{session.definition.steps.find((step) => step.id === answer.stepId)?.title ?? answer.key}</Text><Text style={styles.answerValue}>{formatAnswer(session.definition.steps.find(s => s.id === answer.stepId)?.config.answer || null, answer.value, { ...session.configuration, ...(session.artifactContent || {}), ...Object.fromEntries(session.answers.map(a => [a.key,a.value])) }, emotions) || "—"}</Text></View>
        ))}
      </View>

      {session.artifactContent ? <View style={styles.card}><View style={styles.cardHeading}><Ionicons name="documents-outline" size={19} color={theme.strong} /><Text style={styles.cardTitle}>Material gerado</Text></View>{Object.entries(session.artifactContent).map(([key, value]) => <View key={key} style={styles.answer}><Text style={styles.answerKey}>{fieldLabel(key)}</Text><Text style={styles.answerValue}>{formatAnswer(session.definition.steps.find(s => s.key === key)?.config.answer || null, value, { ...session.configuration, ...(session.artifactContent || {}) }, emotions)}</Text></View>)}</View> : null}

      {session.status === "COMPLETED" ? (
        <View style={styles.card}>
          <View style={styles.cardHeading}><Ionicons name="checkmark-done-outline" size={19} color={theme.strong} /><Text style={styles.cardTitle}>Avaliação profissional da atividade</Text></View>
          <Text style={styles.bodyMuted}>Registre apenas a utilidade percebida da atividade. Este campo não representa medida de eficácia clínica.</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel="Utilidade percebida da atividade" style={styles.feedback}>{(["USEFUL", "PARTIALLY_USEFUL", "NOT_USEFUL"] as const).map((rating) => <Pressable key={rating} accessibilityRole="radio" accessibilityLabel={FEEDBACK_LABELS[rating]} accessibilityState={{ selected: feedback === rating, disabled: busy }} disabled={busy} onPress={() => setFeedback(rating)} style={[styles.feedbackOption, feedback === rating && { borderColor: theme.strong, backgroundColor: theme.soft }]}><Text style={[styles.feedbackText, feedback === rating && [styles.feedbackTextActive, { color: theme.strong }]]}>{FEEDBACK_LABELS[rating]}</Text></Pressable>)}</View>
          <TextInput multiline value={comment} maxLength={500} onChangeText={setComment} placeholder="Comentário opcional" placeholderTextColor={colors.textMuted} style={styles.comment} />
          <Button accentColor={theme.strong} disabled={!feedback || busy} onPress={() => void sendFeedback()}>{busy ? "Enviando…" : "Enviar feedback"}</Button>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 2, minHeight: 34 },
  backText: { fontSize: 13, fontWeight: "700" },
  eyebrow: { fontSize: 10, fontWeight: "800", letterSpacing: 1.4 },
  success: { flexDirection: "row", alignItems: "center", gap: 7, padding: spacing.sm, borderRadius: radius.sm, backgroundColor: colors.primaryFaint },
  successText: { color: colors.positive, fontSize: 12, fontWeight: "700" },
  card: { padding: spacing.md, gap: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  cardHeading: { flexDirection: "row", alignItems: "center", gap: 7 },
  cardTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  body: { color: colors.text, fontSize: 13, lineHeight: 19 },
  bodyMuted: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  footnote: { color: colors.textSubtle, fontSize: 10, lineHeight: 14 },
  answer: { gap: 4, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  answerKey: { color: colors.textMuted, fontSize: 11, fontWeight: "700" },
  answerValue: { color: colors.text, fontSize: 13, lineHeight: 19 },
  feedback: { gap: spacing.sm },
  feedbackOption: { minHeight: 44, justifyContent: "center", alignItems: "center", borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.surface },
  feedbackText: { color: colors.text, fontSize: 13, fontWeight: "600" },
  feedbackTextActive: { fontWeight: "800" },
  comment: { minHeight: 100, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, padding: 12, color: colors.text, textAlignVertical: "top", backgroundColor: colors.surface },
});
