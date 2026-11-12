import { useEffect, useRef, useState } from "react";
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/lib/api";
import { Button, ErrorText, uiStyles } from "@/shared/ui";
import { colors, radius } from "@/theme/tokens";
import { invitationError, validateInvitationForm, type InvitationForm, type InvitationFormErrors } from "../model/invitation-form";

type Props = {
  visible: boolean; accent: string;
  initial?: Partial<InvitationForm>;
  onClose: () => void; onSent: () => void;
};

export function InvitePatientSheet({ visible, accent, initial, onClose, onSent }: Props) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [viewportHeight, setViewportHeight] = useState(height);
  const [keyboardTop, setKeyboardTop] = useState<number | null>(null);
  const keyboardOverlap = Platform.OS === "android" ? Math.max(0, viewportHeight - (keyboardTop ?? viewportHeight)) : 0;
  const [form, setForm] = useState<InvitationForm>({ firstName: "", lastName: "", email: "" });
  const [errors, setErrors] = useState<InvitationFormErrors>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState<keyof InvitationForm | null>(null);
  const pending = useRef(false);
  const mounted = useRef(true);
  const request = useRef<AbortController | null>(null);
  const firstName = useRef<TextInput>(null), lastName = useRef<TextInput>(null), email = useRef<TextInput>(null);

  useEffect(() => {
    mounted.current = true;
    const shown = Keyboard.addListener("keyboardDidShow", event => setKeyboardTop(event.endCoordinates.screenY));
    const hidden = Keyboard.addListener("keyboardDidHide", () => setKeyboardTop(null));
    return () => { mounted.current = false; request.current?.abort(); shown.remove(); hidden.remove(); };
  }, []);
  useEffect(() => {
    if (visible) {
      setForm({ firstName: initial?.firstName ?? "", lastName: initial?.lastName ?? "", email: initial?.email ?? "" });
      setErrors({}); setError("");
    }
  }, [visible, initial?.firstName, initial?.lastName, initial?.email]);

  function close() {
    if (pending.current) return;
    Keyboard.dismiss(); onClose();
  }
  function change(field: keyof InvitationForm, text: string) {
    setForm(previous => ({ ...previous, [field]: text }));
    setErrors(previous => ({ ...previous, [field]: undefined })); setError("");
  }
  async function send() {
    if (pending.current) return;
    const validated = validateInvitationForm(form);
    setErrors(validated.errors); setError("");
    if (!validated.valid) {
      if (validated.errors.firstName) firstName.current?.focus();
      else if (validated.errors.lastName) lastName.current?.focus();
      else email.current?.focus();
      return;
    }
    pending.current = true; setBusy(true);
    const controller = new AbortController(); request.current = controller;
    try {
      const result = await api<{ id: string }>("/invitations", { method: "POST", body: JSON.stringify(validated.value), signal: controller.signal });
      if (!result?.id) throw new Error("O envio ainda não foi confirmado. Tente novamente.");
      if (mounted.current) { Keyboard.dismiss(); onSent(); }
    } catch (reason) {
      if (mounted.current) setError(invitationError(reason));
    } finally {
      pending.current = false; request.current = null;
      if (mounted.current) setBusy(false);
    }
  }

  return <Modal visible={visible} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={close} onShow={() => firstName.current?.focus()}>
    <View style={styles.overlay} onLayout={({ nativeEvent: { layout } }) => setViewportHeight(previous => previous === layout.height ? previous : layout.height)}>
      <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Fechar convite" disabled={busy} onPress={close} />
      <KeyboardAvoidingView style={[styles.keyboard, Platform.OS === "android" && { paddingBottom: keyboardOverlap }]} pointerEvents="box-none" behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={[styles.sheet, { maxHeight: Math.max(120, viewportHeight - insets.top - 24 - keyboardOverlap) }]} accessibilityViewIsModal>
          <View style={styles.handle} accessible={false} />
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={styles.title}>Enviar convite ao paciente</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Fechar convite" disabled={busy} onPress={close} style={styles.close}><Ionicons name="close" size={23} color={colors.textMuted} /></Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"} bounces={false} contentContainerStyle={[styles.content, { paddingBottom: Math.max(20, insets.bottom + 12) }]}>
            <Text style={styles.description}>O paciente receberá o convite por e-mail. O vínculo começa após o aceite.</Text>
            {([{ key: "firstName", label: "Nome", ref: firstName, next: lastName }, { key: "lastName", label: "Sobrenome", ref: lastName, next: email }, { key: "email", label: "E-mail do paciente", ref: email, next: null }] as const).map(field => <View key={field.key} style={styles.field}>
              <Text style={uiStyles.label}>{field.label}</Text>
              <TextInput ref={field.ref} accessibilityLabel={field.label} accessibilityHint={errors[field.key]} value={form[field.key]} editable={!busy} onChangeText={text => change(field.key, text)} onFocus={() => setFocused(field.key)} onBlur={() => setFocused(null)} autoCapitalize={field.key === "email" ? "none" : "words"} autoCorrect={false} keyboardType={field.key === "email" ? "email-address" : "default"} textContentType={field.key === "email" ? "emailAddress" : field.key === "firstName" ? "givenName" : "familyName"} autoComplete={field.key === "email" ? "email" : field.key === "firstName" ? "given-name" : "family-name"} maxLength={field.key === "email" ? 254 : 100} returnKeyType={field.next ? "next" : "send"} submitBehavior="submit" onSubmitEditing={() => field.next ? field.next.current?.focus() : void send()} placeholder={field.key === "email" ? "paciente@exemplo.com" : field.label} placeholderTextColor={colors.textSubtle} selectionColor={accent} style={[uiStyles.input, styles.input, focused === field.key && { borderColor: accent }, errors[field.key] && { borderColor: colors.danger }]} />
              {errors[field.key] ? <Text accessibilityLiveRegion="polite" style={styles.fieldError}>{errors[field.key]}</Text> : null}
            </View>)}
            {error ? <View accessibilityLiveRegion="polite"><ErrorText message={error} /></View> : null}
            <Button accentColor={accent} disabled={busy} onPress={() => void send()}>{busy ? "Enviando…" : "Enviar convite"}</Button>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(29,42,39,0.28)", justifyContent: "flex-end" },
  keyboard: { flex: 1, justifyContent: "flex-end" },
  sheet: { width: "100%", maxWidth: 560, alignSelf: "center", backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingTop: 10, flexShrink: 1 },
  handle: { alignSelf: "center", width: 34, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: 8 },
  heading: { flexDirection: "row", alignItems: "center", paddingLeft: 24, paddingRight: 12, gap: 8 },
  title: { flex: 1, minWidth: 0, color: colors.text, fontSize: 21, lineHeight: 28, fontWeight: "700", letterSpacing: -0.4 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  content: { paddingHorizontal: 24, paddingTop: 6, gap: 16 },
  description: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  field: { gap: 7 },
  input: { backgroundColor: "#FAFBF9", borderRadius: radius.md, minHeight: 50, fontSize: 16 },
  fieldError: { color: colors.danger, fontSize: 12, lineHeight: 17 },
});
