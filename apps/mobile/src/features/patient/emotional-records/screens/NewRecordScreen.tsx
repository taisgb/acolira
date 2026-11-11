import { EmotionFace } from "@/features/emotions/components/EmotionFace";
import { EmotionExplanation } from "@/features/emotions/components/EmotionExplanation";
import { ContextCategories, contextLabels } from "@/features/emotions/components/ContextCategories";
import { useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/lib/api";
import { markEmotionRecordedToday } from "@/lib/emotion-reminder";
import { useAuth } from "@/providers/auth-provider";
import { uuidV7 } from "@/lib/id";
import type { Emotion } from "@/lib/types";
import type { PsychoeducationResult } from "@/features/emotions/model/psychoeducation";
import { Button, ErrorText, Field, Loading, Screen, TextButton } from "@/shared/ui";
import { PatientSpaceBar } from "@/features/professional-space/components/ProfessionalSpaceBrand";
import { colors, radius, spacing } from "@/theme/tokens";
import { hapticSelection, hapticSuccess } from "@/lib/haptics";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import { emotionLook } from "@/features/emotions/model/emotion-presentation";

type RecordStep = "Emoção" | "Detalhar emoção" | "Intensidade" | "Contexto" | "Confirmar";

export default function NewRecordScreen() {
  const { palette } = useProfessionalSpace();
  const { user } = useAuth();
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const compactChoices = windowWidth < 380 || fontScale >= 1.25;
  const [emotions, setEmotions] = useState<Emotion[]>([]);
  const [explanations, setExplanations] = useState<PsychoeducationResult | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const submissionRef = useRef<{ fingerprint: string; clientGeneratedId: string; operationId: string; occurredAt: string } | null>(null);
  const [step, setStep] = useState<RecordStep>("Emoção");
  const [emotion, setEmotion] = useState<Emotion | null>(null);
  const [variantId, setVariantId] = useState<string | null>(null);
  const [intensity, setIntensity] = useState<number | null>(null);
  const [context, setContext] = useState("");
  const [contextTags,setContextTags]=useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    void api<PsychoeducationResult>("/emotions/psychoeducation")
      .then(result => { if (active && result.enabled) setExplanations(result); })
      .catch(() => { /* Explanations are optional and must not affect registration. */ });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    void api<Emotion[]>("/emotions")
      .then(setEmotions)
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Não foi possível carregar as emoções."))
      .finally(() => setLoading(false));
  }, []);

  async function save() {
    if (!emotion || !intensity || step !== "Confirmar") return;
    if (emotion.variants.length && !emotion.variants.some(item => item.id === variantId)) { setStep("Detalhar emoção"); return; }
    if (contextTags.length < 1 || contextTags.length > 4) {setError("Selecione de 1 a 4 categorias para salvar.");return;}
    setSaving(true);
    setError("");
    try {
      const base = { emotionId: emotion.id, emotionVariantId: variantId, intensity, context: context.trim() || null, contextTags };
      const fingerprint = JSON.stringify(base);
      if (!submissionRef.current || submissionRef.current.fingerprint !== fingerprint) {
        submissionRef.current = { fingerprint, clientGeneratedId: uuidV7(), operationId: uuidV7(), occurredAt: new Date().toISOString() };
      }
      const { clientGeneratedId, operationId, occurredAt } = submissionRef.current;
      await api("/emotional-records", { method: "POST", body: JSON.stringify({ clientGeneratedId, operationId, ...base, occurredAt }) });
      if (user?.role === "PATIENT") {
        await markEmotionRecordedToday(user.id).catch(() => undefined);
      }
      hapticSuccess();
      router.replace("/(patient)/(tabs)");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Loading />;

  const steps: RecordStep[] = ["Emoção", ...(emotion?.variants.length === 0 ? [] : ["Detalhar emoção" as const]), "Intensidade", "Contexto", "Confirmar"];
  const stepIndex = steps.indexOf(step);
  const selectedVariant = emotion?.variants.find((variant) => variant.id === variantId)?.name;
  const mainExplanation = explanations?.entries.find(item => item.kind === "MAIN_EMOTION" && item.emotionId === emotion?.id);
  const variantExplanation = explanations?.entries.find(item => item.kind === "VARIANT" && item.emotionId === emotion?.id && item.variantId === variantId);


  return (
    <Screen key={step}>
      <PatientSpaceBar />
      <View style={styles.header}>
        <TextButton accentColor={palette.strong} onPress={() => stepIndex > 0 ? setStep(steps[stepIndex - 1]!) : router.back()}>← Voltar</TextButton>
        <Text style={styles.headerTitle}>Novo registro</Text>
        <TextButton accentColor={palette.strong} onPress={() => router.back()}>Fechar</TextButton>
      </View>

      <View style={styles.progressWrap}>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${((stepIndex + 1) / steps.length) * 100}%` as `${number}%`, backgroundColor: palette.strong }]} />
        </View>
        <Text style={styles.progressText}>{step} · {stepIndex + 1} de {steps.length}</Text>
      </View>

      {step === "Emoção" ? (
        <View style={styles.section}>
          <View style={styles.intro}>
            <Text style={styles.title}>Qual emoção está mais presente agora?</Text>
            <Text style={styles.subtitle}>Escolha a opção que mais se aproxima do que você percebe neste momento.</Text>
          </View>
          {error ? <ErrorText message={error} /> : null}
          <View style={styles.emotionGrid}>
            {emotions.map((item, index) => (
              <EmotionOption
                key={item.id}
                emotion={item}
                selected={emotion?.id === item.id}
                index={index}
                compact={compactChoices}
                onPress={() => {
                  if (emotion?.id !== item.id) setVariantId(null);
                  setEmotion(item);
                }}
              />
            ))}
          </View>
          <EmotionExplanation key={emotion?.id ?? 'no-main-selection'} definition={mainExplanation} accent={palette.strong} faceCode={emotion?.code ?? "TRANQUILITY"} />
          {emotion ? (
            <View style={styles.emotionChoiceActions}>
              <Button accentColor={palette.strong} onPress={() => setStep(emotion.variants.length ? "Detalhar emoção" : "Intensidade")}>Continuar</Button>
            </View>
          ) : null}
        </View>
      ) : null}

      {step === "Detalhar emoção" && emotion ? (
        <View style={styles.section}>
          <View style={styles.selectedEmotionHeader}>
            <View style={[styles.selectedEmotionGlyph, { backgroundColor: emotionLook(emotion.code).background }]}>
              <EmotionFace code={emotion.code} color={emotionLook(emotion.code).foreground} size={49} />
            </View>
            <View style={styles.selectedEmotionCopy}>
              <Text style={styles.kicker}>{emotion.name}</Text>
              <Text style={styles.title}>Como essa emoção aparece para você?</Text>
            </View>
          </View>
          <Text style={styles.subtitle}>Selecione o detalhe que mais se aproxima do que você sente para continuar.</Text>
          <View style={styles.variantWrap}>
            {emotion.variants.map((variant) => {
              const selected = variantId === variant.id;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  key={variant.id}
                  onPress={() => setVariantId(variant.id)}
                  style={({ pressed }) => [styles.variantChip, selected && styles.variantChipSelected, selected ? { borderColor: palette.strong, backgroundColor: palette.soft } : null, pressed && styles.pressed]}
                >
                  <Text style={[styles.variantText, selected && styles.variantTextSelected, selected ? { color: palette.strong } : null]}>{variant.name}</Text>
                </Pressable>
              );
            })}
          </View>
          <EmotionExplanation key={variantId ?? "no-variant-selection"} definition={variantExplanation} accent={palette.strong} faceCode={emotion.code} />
          <Button accentColor={palette.strong} disabled={!selectedVariant} onPress={() => setStep("Intensidade")}>
            Continuar
          </Button>
        </View>
      ) : null}

      {step === "Intensidade" ? (
        <View style={styles.section}>
          <View style={styles.intro}>
            <Text style={styles.title}>Qual a intensidade?</Text>
            <Text style={styles.subtitle}>Não existe resposta certa. Marque o quanto essa emoção está presente agora.</Text>
          </View>
          <View style={styles.intensityScale}>
            {[1, 2, 3, 4, 5].map((value) => {
              const selected = intensity === value;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Intensidade ${value} de 5`}
                  accessibilityState={{ selected }}
                  key={value}
                  onPress={() => { hapticSelection(); setIntensity(value); }}
                  style={({ pressed }) => [styles.intensityOption, selected && styles.intensityOptionSelected, selected ? { backgroundColor: palette.strong, borderColor: palette.strong } : null, pressed && styles.pressed]}
                >
                  <Text style={[styles.intensityNumber, selected && styles.intensityNumberSelected]}>{value}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.intensityLabels}><Text style={styles.scaleLabel}>Leve</Text><Text style={styles.scaleLabel}>Muito intensa</Text></View>
          {intensity ? <Text style={[styles.selectionSummary, { color: palette.strong }]}>Intensidade selecionada: {intensity}/5</Text> : null}
          <Button accentColor={palette.strong} onPress={() => setStep("Contexto")} disabled={!intensity}>Continuar</Button>
        </View>
      ) : null}

      {step === "Contexto" ? (
        <View style={styles.section}>
          <View style={styles.intro}>
            <Text style={styles.title}>Quer registrar um pouco do contexto?</Text>
            <Text style={styles.subtitle}>O texto é opcional e, quando preenchido, será compartilhado com sua psicóloga.</Text>
          </View>
          <View style={[styles.summaryCard, { backgroundColor: palette.faint }]}>
            <View><Text style={styles.summaryLabel}>Emoção</Text><Text style={styles.summaryValue}>{emotion?.name}{selectedVariant ? ` · ${selectedVariant}` : ""}</Text></View>
            <View><Text style={styles.summaryLabel}>Intensidade</Text><Text style={styles.summaryValue}>{intensity}/5</Text></View>
          </View>
          <Field label="Contexto" value={context} onChangeText={setContext} multiline maxLength={4000} placeholder="O que estava acontecendo?" style={styles.contextInput} />
          <ContextCategories tags={contextTags} onTags={setContextTags}/>
          {error ? <ErrorText message={error} /> : null}
          <Button accentColor={palette.strong} onPress={() => {
            if (contextTags.length < 1 || contextTags.length > 4) {
              setError("Selecione de 1 a 4 categorias para continuar.");
              return;
            }
            setError("");
            setStep("Confirmar");
          }}>Continuar</Button>
        </View>
      ) : null}

      {step === "Confirmar" ? (
        <View style={styles.section}>
          <View style={styles.intro}>
            <Text style={styles.title}>Revise antes de salvar</Text>
            <Text style={styles.subtitle}>Se precisar, volte e ajuste seu registro.</Text>
          </View>
          <View style={[styles.reviewCard, { backgroundColor: palette.faint }]}>
            <Text style={styles.summaryLabel}>Emoção</Text>
            <Text style={styles.summaryValue}>{emotion?.name}{selectedVariant ? ` · ${selectedVariant}` : ""}</Text>
            <Text style={styles.summaryLabel}>Intensidade</Text>
            <Text style={styles.summaryValue}>{intensity}/5</Text>
            <Text style={styles.summaryLabel}>Contexto</Text>
            <Text style={styles.summaryValue}>{context.trim() || "Não informado"}</Text>
            <Text style={styles.summaryLabel}>Áreas selecionadas</Text>
            <Text style={styles.summaryValue}>{contextTags.map((tag) => contextLabels[tag] ?? tag).join(", ")}</Text>
          </View>
          <Text style={styles.helper}>O contexto e as áreas deste registro serão compartilhados com sua psicóloga vinculada.</Text>
          {error ? <ErrorText message={error} /> : null}
          <Button accentColor={palette.strong} onPress={save} disabled={saving}>{saving ? "Salvando…" : "Salvar registro"}</Button>
        </View>
      ) : null}
    </Screen>
  );
}


function EmotionOption({ emotion, selected, compact, onPress }: { emotion: Emotion; selected: boolean; index: number; compact: boolean; onPress(): void }) {
 const {palette}=useProfessionalSpace();const look=emotionLook(emotion.code);
 return <View style={[styles.emotionCell,compact&&styles.emotionCellCompact]}>
  <Pressable accessibilityRole="button" accessibilityState={{selected}} accessibilityLabel={emotion.name} onPress={()=>{hapticSelection();onPress();}}
   style={[styles.emotionCard,selected&&{borderColor:palette.strong}]}>
   <View style={[styles.emotionGlyph,{backgroundColor:look.background}]}><EmotionFace code={emotion.code} selected={selected} color={look.foreground}/></View>
   <Text style={[styles.emotionName,selected&&{color:palette.strong}]}>{emotion.name}</Text>
   {selected?<View style={[styles.selectedBadge,{backgroundColor:palette.strong}]}><Ionicons name="checkmark" size={10} color={colors.textOnAction}/></View>:null}
  </Pressable>
 </View>;
}

const styles = StyleSheet.create({
  header: { minHeight: 40, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  headerTitle: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  progressWrap: { gap: spacing.xs },
  progressTrack: { height: 4, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: radius.pill, backgroundColor: colors.primary },
  progressText: { color: colors.textSubtle, fontSize: 12, fontWeight: "600" },
  section: { gap: spacing.lg },
  intro: { gap: spacing.xs },
  title: { color: colors.text, fontSize: 27, lineHeight: 33, fontWeight: "700", letterSpacing: -0.7 },
  subtitle: { color: colors.textMuted, fontSize: 15, lineHeight: 22 },
  emotionGrid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 },
  emotionChoiceActions: { gap: spacing.sm },
  reviewCard: { gap: spacing.sm, padding: spacing.lg, borderRadius: radius.md },
  emotionCell: { width: "33.333%", padding: 4 },
  emotionCellCompact: { width: "50%" },
  emotionCard: { minHeight: 100, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: 16, paddingVertical: 13, paddingHorizontal: 8, alignItems: "center", justifyContent: "center", gap: spacing.xs, position: "relative" },
  emotionCardSelected: { borderColor: colors.primary, backgroundColor: colors.primaryFaint },
  emotionGlyph: { width: 56, height: 56, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  emotionName: { color: colors.text, fontSize: 13, lineHeight: 17, fontWeight: "600", textAlign: "center" },
  emotionNameSelected: { color: colors.primary },
  selectedBadge: { position: "absolute", top: 8, right: 8, width: 16, height: 16, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary },
  selectedEmotionHeader: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  selectedEmotionGlyph: { width: 54, height: 54, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  selectedEmotionGlyphText: { fontSize: 28, fontWeight: "500" },
  selectedEmotionCopy: { flex: 1, gap: 2 },
  kicker: { color: colors.primary, fontSize: 13, fontWeight: "800" },
  variantWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  variantChip: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 15, paddingVertical: 12, minHeight: 44, justifyContent: "center", maxWidth: "100%" },
  variantChipSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  variantText: { color: colors.text, fontSize: 14, fontWeight: "600" },
  variantTextSelected: { color: colors.primary },
  intensityScale: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm, paddingTop: spacing.sm },
  intensityOption: { flex: 1, aspectRatio: 1, maxHeight: 58, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  intensityOptionSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  intensityNumber: { color: colors.text, fontSize: 18, fontWeight: "700" },
  intensityNumberSelected: { color: colors.textOnAction },
  intensityLabels: { flexDirection: "row", justifyContent: "space-between", marginTop: -spacing.sm },
  scaleLabel: { color: colors.textSubtle, fontSize: 12 },
  selectionSummary: { color: colors.primary, fontSize: 14, fontWeight: "700", textAlign: "center" },
  summaryCard: { flexDirection: "row", gap: spacing.lg, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.primaryFaint },
  summaryLabel: { color: colors.textMuted, fontSize: 11, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.6 },
  summaryValue: { color: colors.text, fontSize: 15, fontWeight: "700", marginTop: 3 },
  contextInput: { minHeight: 126, textAlignVertical: "top" },
  helper: { color: colors.textSubtle, fontSize: 12, lineHeight: 18, textAlign: "center" },
  explanation: { paddingVertical: 4, gap: 2, width: "100%" },
  explanationHeading: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  explanationKicker: { fontSize: 12, fontWeight: '700' },
  explanationText: { color: colors.text, fontSize: 14, lineHeight: 21 },
  explanationStrong: { fontWeight: '700', color: colors.text },
  explanationAction: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', minHeight: 44, paddingVertical: 6 },
  explanationActionText: { fontWeight: '700', fontSize: 13 },
  explanationMore: { gap: spacing.sm, paddingTop: spacing.xs },
  explanationBody: { color: colors.text, fontSize: 13, lineHeight: 20 },
  explanationMuted: { color: colors.textMuted, fontSize: 13, lineHeight: 20 },
  explanationNotice: { color: colors.textSubtle, fontSize: 11, lineHeight: 17 },
  pressed: { opacity: 0.78 },
});

