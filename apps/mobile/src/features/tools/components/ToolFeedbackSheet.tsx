import { useEffect, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors } from "@/theme/tokens";

export type ToolFeedbackRating = "EASY" | "NEUTRAL" | "DIFFICULT";
const options: { value: ToolFeedbackRating; label: string; icon: "happy-outline" | "remove-outline" | "cloud-outline" }[] = [
  { value: "EASY", label: "Fácil", icon: "happy-outline" },
  { value: "NEUTRAL", label: "Neutra", icon: "remove-outline" },
  { value: "DIFFICULT", label: "Difícil", icon: "cloud-outline" },
];

export function ToolFeedbackSheet({ visible, rating, onRating, comment, onComment, canComment, saving, error, accent, soft, onSubmit, onSkip }: {
  visible: boolean;
  rating: ToolFeedbackRating | "";
  onRating(rating: ToolFeedbackRating): void;
  comment: string;
  onComment(text: string): void;
  canComment: boolean;
  saving: boolean;
  error: string;
  accent: string;
  soft: string;
  onSubmit(): void;
  onSkip(): void;
}) {
  const insets = useSafeAreaInsets();
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => { void AccessibilityInfo.isReduceMotionEnabled().then(setReducedMotion).catch(() => undefined); }, []);

  return (
    <Modal visible={visible} transparent animationType={reducedMotion ? "none" : "slide"} statusBarTranslucent onRequestClose={() => { if (!saving) onSkip(); }}>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable style={styles.scrim} disabled={saving} accessibilityLabel="Fechar feedback" onPress={onSkip} />
        <View style={[styles.sheet, { paddingBottom: Math.max(16, insets.bottom + 10) }]}>
          <View style={styles.handle} accessible={false}/>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
            <View style={styles.top}>
              <View style={[styles.check, { backgroundColor: soft }]}><Ionicons name="checkmark-circle-outline" size={26} color={accent} /></View>
              <Pressable accessibilityRole="button" disabled={saving} onPress={onSkip} accessibilityLabel="Agora não" hitSlop={10} style={styles.close}><Ionicons name="close" size={24} color={colors.textMuted} /></Pressable>
            </View>
            <Text accessibilityRole="header" style={styles.title}>Como foi sua experiência?</Text>
            <Text style={styles.description}>A prática foi concluída. Conte como foi realizá-la. Esta resposta descreve sua experiência e não é uma avaliação clínica.</Text>
            <View style={styles.choices}>
              {options.map((option) => {
                const selected = rating === option.value;
                return (
                  <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ selected }} disabled={saving} onPress={() => onRating(option.value)} style={[styles.option, selected && { backgroundColor: soft, borderColor: accent, borderWidth: 2 }]}>
                    <Ionicons name={option.icon} size={25} color={selected ? accent : colors.textMuted} />
                    <Text style={[styles.optionLabel, selected && { color: accent }]}>{option.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            {canComment ? (
              <View style={styles.commentSection}>
                <Text style={styles.commentLabel}>Quer acrescentar algo? <Text style={styles.optional}>(opcional)</Text></Text>
                <TextInput accessibilityLabel="Comentário sobre a experiência" editable={!saving} multiline numberOfLines={3} maxLength={500} textAlignVertical="top" value={comment} onChangeText={onComment} placeholder="Conte como foi, se desejar..." placeholderTextColor={colors.textSubtle} style={styles.comment}/>
                <Text style={styles.counter}>{comment.length}/500</Text>
              </View>
            ) : null}
            {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: !rating || saving, busy: saving }} disabled={!rating || saving} onPress={onSubmit} style={[styles.button, { backgroundColor: accent }, (!rating || saving) && styles.buttonDisabled]}>
              {saving ? <ActivityIndicator color={colors.textOnAction}/> : <><Text style={styles.buttonText}>Enviar feedback</Text><Ionicons name="arrow-forward" size={20} color={colors.textOnAction}/></>}
            </Pressable>
            <Pressable accessibilityRole="button" disabled={saving} onPress={onSkip} style={styles.skip}><Text style={[styles.skipText, { color: accent }]}>Agora não</Text></Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end" },
  scrim: { position: "absolute", top: 0, left: 0, bottom: 0, right: 0, backgroundColor: "rgba(18,30,26,0.48)" },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 12, paddingHorizontal: 22, maxHeight: "91%" },
  handle: { height: 4, width: 46, borderRadius: 3, backgroundColor: colors.border, alignSelf: "center", marginBottom: 14 },
  content: { paddingBottom: 6, gap: 16 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  check: { width: 48, height: 48, borderRadius: 24, justifyContent: "center", alignItems: "center" },
  close: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 25, lineHeight: 31, fontWeight: "800", color: colors.text, letterSpacing: -.6 },
  description: { fontSize: 14, lineHeight: 21, color: colors.textMuted },
  choices: { flexDirection: "row", gap: 8 },
  option: { flex: 1, minHeight: 86, borderRadius: 16, borderWidth: 1, borderColor: colors.border, justifyContent: "center", alignItems: "center", gap: 8, padding: 9 },
  optionLabel: { fontSize: 13, color: colors.text, fontWeight: "700" },
  commentSection: { gap: 7 },
  commentLabel: { color: colors.text, fontSize: 14, fontWeight: "700" },
  optional: { color: colors.textMuted, fontWeight: "400" },
  comment: { minHeight: 83, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 12, fontSize: 14, color: colors.text, backgroundColor: colors.background },
  counter: { textAlign: "right", color: colors.textMuted, fontSize: 11 },
  error: { color: colors.danger, fontSize: 13, lineHeight: 19 },
  button: { minHeight: 54, borderRadius: 15, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 10 },
  buttonDisabled: { opacity: .42 },
  buttonText: { color: colors.textOnAction, fontWeight: "700", fontSize: 15 },
  skip: { alignItems: "center", justifyContent: "center", minHeight: 36 },
  skipText: { fontWeight: "700", fontSize: 13 },
});
