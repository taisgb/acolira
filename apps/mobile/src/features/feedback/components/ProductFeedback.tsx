import { useEffect, useRef, useState, type ComponentProps } from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/lib/api";
import { mobileEnvironment } from "@/lib/environment";
import { hapticError, hapticSelection, hapticSuccess } from "@/lib/haptics";
import type { FeedbackCategory, FeedbackCreated } from "@/lib/types";
import { colors, radius, spacing } from "@/theme/tokens";

const categoryOptions: { value: FeedbackCategory; label: string; icon: ComponentProps<typeof Ionicons>["name"] }[] = [
  { value: "BUG", label: "Encontrei um erro", icon: "bug-outline" },
  { value: "CONFUSING", label: "Algo ficou confuso", icon: "help-circle-outline" },
  { value: "SUGGESTION", label: "Tenho uma sugestão", icon: "bulb-outline" },
  { value: "POSITIVE", label: "Gostei de algo", icon: "heart-outline" },
  { value: "OTHER", label: "Outro", icon: "chatbubble-ellipses-outline" },
];

function cleanRoute(route: string) {
  const path = route.split(/[?#]/, 1)[0] || "/";
  return path.length <= 200 ? path : path.slice(0, 200);
}

export function ProductFeedbackSheet({
  visible,
  onClose,
  route,
  accentColor = colors.primary,
}: {
  visible: boolean;
  onClose(): void;
  route: string;
  accentColor?: string;
}) {
  const insets = useSafeAreaInsets();
  const inputRef = useRef<TextInput>(null);
  const [category, setCategory] = useState<FeedbackCategory>("SUGGESTION");
  const [message, setMessage] = useState("");
  const [contactAllowed, setContactAllowed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<FeedbackCreated | null>(null);

  useEffect(() => {
    if (!visible) return;
    setCategory("SUGGESTION");
    setMessage("");
    setContactAllowed(false);
    setError("");
    setSent(null);
  }, [visible]);

  useEffect(() => {
    if (!visible || sent) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 300);
    return () => clearTimeout(timer);
  }, [visible, sent]);

  function close() {
    if (busy) return;
    Keyboard.dismiss();
    onClose();
  }

  async function submit() {
    const cleanMessage = message.trim();
    if (cleanMessage.length < 3) {
      setError("Conte um pouco mais para conseguirmos entender seu feedback.");
      inputRef.current?.focus();
      hapticError();
      return;
    }

    setBusy(true);
    setError("");
    try {
      const result = await api<FeedbackCreated>("/feedback", {
        method: "POST",
        body: JSON.stringify({
          category,
          message: cleanMessage,
          route: cleanRoute(route),
          clientVersion: `mobile-${mobileEnvironment.appVersion}`,
          contactAllowed,
        }),
      });
      setSent(result);
      Keyboard.dismiss();
      hapticSuccess();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível enviar seu feedback. Tente novamente.");
      hapticError();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.modalRoot} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar feedback" style={styles.backdrop} onPress={close} />
        <View accessibilityViewIsModal style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
          <View style={styles.handle} />
          <View style={styles.heading}>
            <View style={styles.headingCopy}>
              <Text style={[styles.eyebrow, { color: accentColor }]}>PROGRAMA BETA</Text>
              <Text style={styles.title}>Envie seu feedback</Text>
              <Text style={styles.subtitle}>Conte o que funcionou bem ou o que podemos melhorar.</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Fechar" disabled={busy} hitSlop={10} onPress={close} style={({ pressed }) => [styles.closeButton, pressed && styles.closePressed, busy && styles.disabled]}>
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </Pressable>
          </View>

          {sent ? (
            <View style={styles.success} accessibilityLiveRegion="polite">
              <View style={[styles.successIcon, { backgroundColor: `${accentColor}18` }]}>
                <Ionicons name="checkmark" size={28} color={accentColor} />
              </View>
              <Text style={styles.successTitle}>Feedback recebido</Text>
              <Text style={styles.successText}>Seu retorno foi registrado e ajuda a melhorar o Acolira durante o beta.</Text>
              <Pressable accessibilityRole="button" onPress={close} style={({ pressed }) => [styles.primaryButton, { backgroundColor: accentColor }, pressed && styles.primaryPressed]}>
                <Text style={styles.primaryButtonText}>Fechar</Text>
              </Pressable>
            </View>
          ) : (
            <ScrollView style={styles.scroll} contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Tipo de feedback</Text>
                <View style={styles.categoryGrid}>
                  {categoryOptions.map((option) => {
                    const selected = category === option.value;
                    return (
                      <Pressable
                        key={option.value}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: selected, disabled: busy }}
                        disabled={busy}
                        onPress={() => { setCategory(option.value); hapticSelection(); }}
                        style={({ pressed }) => [styles.category, selected && { borderColor: accentColor, backgroundColor: `${accentColor}0F` }, pressed && styles.categoryPressed, busy && styles.disabled]}
                      >
                        <Ionicons name={option.icon} size={18} color={selected ? accentColor : colors.textMuted} />
                        <Text style={[styles.categoryText, selected && { color: accentColor }]}>{option.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <View style={styles.labelRow}>
                  <Text style={styles.label}>O que você gostaria de contar?</Text>
                  <Text style={styles.counter}>{message.length}/3000</Text>
                </View>
                <TextInput
                  ref={inputRef}
                  value={message}
                  editable={!busy}
                  multiline
                  maxLength={3000}
                  textAlignVertical="top"
                  placeholder="Conte o que aconteceu ou o que você gostaria de melhorar."
                  placeholderTextColor={colors.textSubtle}
                  onChangeText={setMessage}
                  style={styles.textarea}
                  accessibilityLabel="Mensagem do feedback"
                />
              </View>

              <View style={styles.privacyNote}>
                <Ionicons name="shield-checkmark-outline" size={19} color={accentColor} />
                <Text style={styles.privacyText}>Não inclua informações clínicas ou dados de outras pessoas neste relato. Evite nomes de pacientes, conteúdo de sessões e registros emocionais.</Text>
              </View>

              <View style={styles.contactRow}>
                <View style={styles.contactCopy}>
                  <Text style={styles.contactTitle}>Autorizar contato</Text>
                  <Text style={styles.contactText}>Podemos entrar em contato para entender melhor este feedback.</Text>
                </View>
                <Switch
                  accessibilityLabel="Autorizar contato sobre este feedback"
                  value={contactAllowed}
                  disabled={busy}
                  onValueChange={setContactAllowed}
                  trackColor={{ false: colors.border, true: `${accentColor}55` }}
                  thumbColor={contactAllowed ? accentColor : colors.surface}
                />
              </View>

              {error ? <View style={styles.errorBox} accessibilityRole="alert"><Ionicons name="alert-circle-outline" size={18} color={colors.danger} /><Text style={styles.errorText}>{error}</Text></View> : null}

              <View style={styles.actions}>
                <Pressable accessibilityRole="button" disabled={busy} onPress={close} style={({ pressed }) => [styles.secondaryButton, pressed && styles.secondaryPressed, busy && styles.disabled]}>
                  <Text style={styles.secondaryButtonText}>Cancelar</Text>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={busy || message.trim().length < 3} onPress={() => void submit()} style={({ pressed }) => [styles.primaryButton, { backgroundColor: accentColor }, pressed && styles.primaryPressed, (busy || message.trim().length < 3) && styles.primaryDisabled]}>
                  {busy ? <ActivityIndicator color={colors.surface} size="small" /> : <Text style={styles.primaryButtonText}>Enviar feedback</Text>}
                </Pressable>
              </View>
            </ScrollView>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(18,31,27,0.42)" },
  sheet: { maxHeight: "92%", backgroundColor: colors.background, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingTop: spacing.sm, paddingHorizontal: spacing.lg, shadowColor: "#10241F", shadowOpacity: 0.18, shadowRadius: 22, shadowOffset: { width: 0, height: -8 }, elevation: 16 },
  handle: { alignSelf: "center", width: 38, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: spacing.md },
  heading: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: spacing.md, marginBottom: spacing.md },
  headingCopy: { flex: 1, gap: 4 },
  eyebrow: { fontSize: 10, lineHeight: 14, fontWeight: "900", letterSpacing: 1 },
  title: { color: colors.text, fontSize: 23, lineHeight: 29, fontWeight: "800", letterSpacing: -0.45 },
  subtitle: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  closeButton: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceMuted },
  closePressed: { backgroundColor: colors.primarySoft },
  scroll: { flexShrink: 1 },
  form: { paddingBottom: spacing.sm, gap: spacing.md },
  fieldGroup: { gap: spacing.xs },
  labelRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  label: { color: colors.text, fontSize: 13, lineHeight: 18, fontWeight: "700" },
  counter: { color: colors.textSubtle, fontSize: 11, fontVariant: ["tabular-nums"] },
  categoryGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  category: { minHeight: 42, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 12, paddingVertical: 9, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, backgroundColor: colors.surface },
  categoryPressed: { backgroundColor: colors.surfaceMuted },
  categoryText: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  textarea: { minHeight: 132, maxHeight: 230, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, color: colors.text, fontSize: 15, lineHeight: 21 },
  privacyNote: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, padding: 12, borderRadius: radius.md, backgroundColor: colors.primaryFaint, borderWidth: 1, borderColor: colors.primarySoft },
  privacyText: { flex: 1, color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  contactRow: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  contactCopy: { flex: 1, gap: 2 },
  contactTitle: { color: colors.text, fontSize: 13, fontWeight: "700" },
  contactText: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  errorBox: { flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 12, borderRadius: radius.sm, backgroundColor: colors.dangerSoft },
  errorText: { flex: 1, color: colors.danger, fontSize: 12, lineHeight: 18, fontWeight: "600" },
  actions: { flexDirection: "row", gap: spacing.sm, paddingTop: spacing.xs },
  primaryButton: { flex: 1, minHeight: 48, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.md },
  primaryPressed: { opacity: 0.88 },
  primaryDisabled: { opacity: 0.48 },
  primaryButtonText: { color: colors.surface, fontSize: 14, fontWeight: "800" },
  secondaryButton: { flex: 1, minHeight: 48, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  secondaryPressed: { backgroundColor: colors.surfaceMuted },
  secondaryButtonText: { color: colors.text, fontSize: 14, fontWeight: "700" },
  success: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xl, paddingHorizontal: spacing.md },
  successIcon: { width: 58, height: 58, borderRadius: 29, alignItems: "center", justifyContent: "center", marginBottom: spacing.xs },
  successTitle: { color: colors.text, fontSize: 20, lineHeight: 26, fontWeight: "800" },
  successText: { color: colors.textMuted, fontSize: 14, lineHeight: 21, textAlign: "center", marginBottom: spacing.sm },
  disabled: { opacity: 0.55 },
});
