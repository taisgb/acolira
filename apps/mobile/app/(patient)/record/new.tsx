import { ContextCategories } from "@/components/context-categories";
import { useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/lib/api";
import { uuidV7 } from "@/lib/id";
import type { Emotion } from "@/lib/types";
import { Button, ErrorText, Field, Loading, Screen, TextButton } from "@/components/ui";
import { PatientSpaceBar } from "@/components/professional-space-brand";
import { colors, radius, spacing } from "@/theme/tokens";
import { hapticSelection, hapticSuccess } from "@/lib/haptics";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import { emotionLook } from "@/lib/emotion-presentation";

function progressLabel(step: number) {
  return ["Emoção", "Palavra", "Intensidade", "Contexto"][step] ?? "Registro";
}

export default function NewRecordScreen() {
  const { palette } = useProfessionalSpace();
  const [emotions, setEmotions] = useState<Emotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const submissionRef = useRef<{ fingerprint: string; clientGeneratedId: string; operationId: string; occurredAt: string } | null>(null);
  const [step, setStep] = useState(0);
  const [emotion, setEmotion] = useState<Emotion | null>(null);
  const [variantId, setVariantId] = useState<string | null>(null);
  const [intensity, setIntensity] = useState<number | null>(null);
  const [context, setContext] = useState("");
  const [contextTags,setContextTags]=useState<string[]>([]);
  const [contextAnalysisAllowed,setContextAnalysisAllowed]=useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void api<Emotion[]>("/emotions")
      .then(setEmotions)
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Não foi possível carregar as emoções."))
      .finally(() => setLoading(false));
  }, []);

  async function save() {
    if (!emotion || !intensity) return;
    setSaving(true);
    setError("");
    try {
      const base = { emotionId: emotion.id, emotionVariantId: variantId, intensity, context: context.trim() || null, contextTags, contextAnalysisAllowed };
      const fingerprint = JSON.stringify(base);
      if (!submissionRef.current || submissionRef.current.fingerprint !== fingerprint) {
        submissionRef.current = { fingerprint, clientGeneratedId: uuidV7(), operationId: uuidV7(), occurredAt: new Date().toISOString() };
      }
      const { clientGeneratedId, operationId, occurredAt } = submissionRef.current;
      await api("/emotional-records", { method: "POST", body: JSON.stringify({ clientGeneratedId, operationId, ...base, occurredAt }) });
      hapticSuccess();
      router.replace("/(patient)/(tabs)");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Loading />;

  const selectedVariant = emotion?.variants.find((variant) => variant.id === variantId)?.name;

  return (
    <Screen>
      <PatientSpaceBar />
      <View style={styles.header}>
        <TextButton accentColor={palette.strong} onPress={() => step > 0 ? setStep((old) => Math.max(0, old - 1)) : router.back()}>← Voltar</TextButton>
        <Text style={styles.headerTitle}>Novo registro</Text>
        <TextButton accentColor={palette.strong} onPress={() => router.back()}>Fechar</TextButton>
      </View>

      <View style={styles.progressWrap}>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${((step + 1) / 4) * 100}%` as `${number}%`, backgroundColor: palette.strong }]} />
        </View>
        <Text style={styles.progressText}>{progressLabel(step)} · {step + 1} de 4</Text>
      </View>

      {step === 0 ? (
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
                onPress={() => {
                  setEmotion(item);
                  setVariantId(null);
                  setTimeout(() => setStep(1), 130);
                }}
              />
            ))}
          </View>
        </View>
      ) : null}

      {step === 1 && emotion ? (
        <View style={styles.section}>
          <View style={styles.selectedEmotionHeader}>
            <View style={[styles.selectedEmotionGlyph, { backgroundColor: emotionLook(emotion.name, emotion.displayOrder).background }]}>
              <Ionicons
                name={emotionLook(emotion.name, emotion.displayOrder).icon}
                size={27}
                color={emotionLook(emotion.name, emotion.displayOrder).foreground}
              />
            </View>
            <View style={styles.selectedEmotionCopy}>
              <Text style={styles.kicker}>{emotion.name}</Text>
              <Text style={styles.title}>Qual palavra descreve melhor?</Text>
            </View>
          </View>
          <Text style={styles.subtitle}>Essa etapa é opcional. Você pode continuar apenas com a emoção principal.</Text>
          <View style={styles.variantWrap}>
            {emotion.variants.map((variant) => {
              const selected = variantId === variant.id;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  key={variant.id}
                  onPress={() => setVariantId(selected ? null : variant.id)}
                  style={({ pressed }) => [styles.variantChip, selected && styles.variantChipSelected, selected ? { borderColor: palette.strong, backgroundColor: palette.soft } : null, pressed && styles.pressed]}
                >
                  <Text style={[styles.variantText, selected && styles.variantTextSelected, selected ? { color: palette.strong } : null]}>{variant.name}</Text>
                </Pressable>
              );
            })}
          </View>
          <Button accentColor={palette.strong} onPress={() => setStep(2)}>Continuar</Button>
        </View>
      ) : null}

      {step === 2 ? (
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
          <Button accentColor={palette.strong} onPress={() => setStep(3)} disabled={!intensity}>Continuar</Button>
        </View>
      ) : null}

      {step === 3 ? (
        <View style={styles.section}>
          <View style={styles.intro}>
            <Text style={styles.title}>Quer registrar um pouco do contexto?</Text>
            <Text style={styles.subtitle}>Opcional. Uma frase curta já pode ajudar a lembrar o que estava acontecendo.</Text>
          </View>
          <View style={[styles.summaryCard, { backgroundColor: palette.faint }]}>
            <View><Text style={styles.summaryLabel}>Emoção</Text><Text style={styles.summaryValue}>{emotion?.name}{selectedVariant ? ` · ${selectedVariant}` : ""}</Text></View>
            <View><Text style={styles.summaryLabel}>Intensidade</Text><Text style={styles.summaryValue}>{intensity}/5</Text></View>
          </View>
          <Field label="Contexto" value={context} onChangeText={setContext} multiline maxLength={4000} placeholder="O que estava acontecendo?" style={styles.contextInput} />
          <ContextCategories tags={contextTags} allowed={contextAnalysisAllowed} onTags={setContextTags} onAllowed={setContextAnalysisAllowed}/>
          {error ? <ErrorText message={error} /> : null}
          <Button accentColor={palette.strong} onPress={save} disabled={saving}>{saving ? "Salvando…" : "Salvar registro"}</Button>
          <Text style={styles.helper}>Você poderá editar o contexto depois pelo histórico.</Text>
        </View>
      ) : null}
    </Screen>
  );
}

function EmotionOption({ emotion, selected, index, onPress }: { emotion: Emotion; selected: boolean; index: number; onPress(): void }) {
  const { palette } = useProfessionalSpace();
  const scale = useRef(new Animated.Value(0.94)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(10)).current;
  const look = emotionLook(emotion.name, index);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 240, delay: Math.min(index * 28, 250), easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 260, delay: Math.min(index * 28, 250), easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, delay: Math.min(index * 28, 250), speed: 20, bounciness: 4, useNativeDriver: true }),
    ]).start();
  }, [index, opacity, scale, translateY]);

  function press() {
    hapticSelection();
    Animated.sequence([
      Animated.timing(scale, { toValue: 0.96, duration: 70, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, speed: 24, bounciness: 5, useNativeDriver: true }),
    ]).start();
    onPress();
  }

  return (
    <Animated.View style={[styles.emotionCell, { opacity, transform: [{ translateY }, { scale }] }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={emotion.name}
        onPress={press}
        style={({ pressed }) => [styles.emotionCard, selected && styles.emotionCardSelected, selected ? { borderColor: palette.strong, backgroundColor: palette.faint } : null, pressed && styles.pressed]}
      >
        <View style={[styles.emotionGlyph, { backgroundColor: look.background }]}>
          <Ionicons name={look.icon} size={24} color={look.foreground} />
        </View>
        <Text numberOfLines={2} style={[styles.emotionName, selected && styles.emotionNameSelected, selected ? { color: palette.strong } : null]}>{emotion.name}</Text>
        {selected ? <View style={[styles.selectedBadge, { backgroundColor: palette.strong }]}><Ionicons name="checkmark" size={12} color="#FFFFFF" /></View> : null}
      </Pressable>
    </Animated.View>
  );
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
  emotionCell: { width: "33.333%", padding: 4 },
  emotionCard: { minHeight: 116, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.md, paddingVertical: 14, paddingHorizontal: 8, alignItems: "center", justifyContent: "center", gap: spacing.sm, position: "relative" },
  emotionCardSelected: { borderColor: colors.primary, backgroundColor: colors.primaryFaint },
  emotionGlyph: { width: 48, height: 48, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  emotionName: { color: colors.text, fontSize: 13, lineHeight: 17, fontWeight: "600", textAlign: "center" },
  emotionNameSelected: { color: colors.primary },
  selectedBadge: { position: "absolute", top: 8, right: 8, width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary },
  selectedEmotionHeader: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  selectedEmotionGlyph: { width: 54, height: 54, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  selectedEmotionGlyphText: { fontSize: 28, fontWeight: "500" },
  selectedEmotionCopy: { flex: 1, gap: 2 },
  kicker: { color: colors.primary, fontSize: 13, fontWeight: "800" },
  variantWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  variantChip: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: 15, paddingVertical: 10 },
  variantChipSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  variantText: { color: colors.text, fontSize: 14, fontWeight: "600" },
  variantTextSelected: { color: colors.primary },
  intensityScale: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm, paddingTop: spacing.sm },
  intensityOption: { flex: 1, aspectRatio: 1, maxHeight: 58, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  intensityOptionSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  intensityNumber: { color: colors.text, fontSize: 18, fontWeight: "700" },
  intensityNumberSelected: { color: "#FFFFFF" },
  intensityLabels: { flexDirection: "row", justifyContent: "space-between", marginTop: -spacing.sm },
  scaleLabel: { color: colors.textSubtle, fontSize: 12 },
  selectionSummary: { color: colors.primary, fontSize: 14, fontWeight: "700", textAlign: "center" },
  summaryCard: { flexDirection: "row", gap: spacing.lg, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.primaryFaint },
  summaryLabel: { color: colors.textMuted, fontSize: 11, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.6 },
  summaryValue: { color: colors.text, fontSize: 15, fontWeight: "700", marginTop: 3 },
  contextInput: { minHeight: 126, textAlignVertical: "top" },
  helper: { color: colors.textSubtle, fontSize: 12, lineHeight: 18, textAlign: "center" },
  pressed: { opacity: 0.78 },
});
