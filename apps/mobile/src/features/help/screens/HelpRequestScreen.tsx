import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams } from "expo-router";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import type { FeedbackCreated } from "@/lib/types";
import { Screen } from "@/shared/ui";
import { colors, radius, spacing } from "@/theme/tokens";
import { supportTypes, type HelpRole } from "../content/catalog";

type Props = { accentColor?: string };
export default function HelpRequestScreen({ accentColor = colors.primary }: Props) {
  const { user } = useAuth();
  const { category: queryCategory } = useLocalSearchParams<{ category?: string }>();
  const role: HelpRole = user?.role === "PSYCHOLOGIST" ? "PSYCHOLOGIST" : "PATIENT";
  const categories = supportTypes[role];
  const suggested = typeof queryCategory === "string" && categories.some(c => c.id === queryCategory) ? queryCategory : "";
  const [selected, setSelected] = useState<string | null>(null);
  const category = selected ?? suggested;
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const categoryLabel = useMemo(() => categories.find(c => c.id === category)?.label ?? "", [categories, category]);
  const valid = category.length > 0 && subject.trim().length >= 3 && description.trim().length >= 10;

  const submit = async () => {
    if (busy) return;
    if (!valid) { setError("Preencha o tipo de ajuda, o assunto e uma descrição com pelo menos 10 caracteres."); return; }
    // O backend já identifica o usuário pela sessão. Não enviar userId nem dados clínicos automaticamente.
    const message = `[SOLICITACAO DE SUPORTE]\nTipo: ${categoryLabel}\nAssunto: ${subject.trim()}\nDescricao:\n${description.trim()}`;
    if (message.length > 3000) { setError("Sua mensagem ultrapassou o tamanho permitido. Resuma a descrição."); return; }
    setBusy(true); setError("");
    try {
      await api<FeedbackCreated>("/feedback", {
        method: "POST",
        body: JSON.stringify({
          category: category === "technical" ? "BUG" : "OTHER",
          message,
          route: "/help/support",
          contactAllowed: true,
        }),
      });
      setSent(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível enviar sua solicitação. Tente novamente.");
    } finally { setBusy(false); }
  };

  return (
    <Screen>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={10} onPress={() => router.back()} style={styles.back}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle} accessibilityRole="header">Preciso de ajuda</Text>
      </View>

      {sent ? (
        <View style={styles.success} accessibilityLiveRegion="polite">
          <View style={[styles.successIcon, { backgroundColor: `${accentColor}14` }]}>
            <Ionicons name="checkmark-circle-outline" size={42} color={accentColor} />
          </View>
          <Text style={styles.successTitle}>Solicitação enviada</Text>
          <Text style={styles.successText}>Recebemos sua mensagem. Você poderá acompanhar o atendimento pelos canais disponibilizados pelo Acolira.</Text>
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={[styles.button, { backgroundColor: accentColor }]}>
            <Text style={styles.buttonText}>Voltar à Central de Ajuda</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.form}>
          <Text style={styles.title} accessibilityRole="header">Conte como podemos ajudar</Text>
          <Text style={styles.subtitle}>Sua mensagem será encaminhada à equipe do Acolira.</Text>

          <View style={styles.field}>
            <Text style={styles.label}>Tipo de ajuda *</Text>
            <View style={styles.options}>
              {categories.map(option => (
                <Pressable
                  key={option.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: category === option.id, disabled: busy }}
                  disabled={busy}
                  onPress={() => { setSelected(option.id); setError(""); }}
                  style={[styles.chip, category === option.id && { borderColor: accentColor, backgroundColor: `${accentColor}12` }]}
                >
                  <Text style={[styles.chipText, category === option.id && { color: accentColor }]}>{option.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.field}>
            <View style={styles.fieldHeading}><Text style={styles.label}>Assunto *</Text><Text style={styles.count}>{subject.length}/100</Text></View>
            <TextInput value={subject} onChangeText={setSubject} editable={!busy} maxLength={100} accessibilityLabel="Assunto da solicitação" placeholder="Resuma sua dúvida" placeholderTextColor={colors.textSubtle} style={styles.input} />
          </View>
          <View style={styles.field}>
            <View style={styles.fieldHeading}><Text style={styles.label}>Descrição *</Text><Text style={styles.count}>{description.length}/2400</Text></View>
            <TextInput value={description} onChangeText={setDescription} editable={!busy} maxLength={2400} accessibilityLabel="Descrição da solicitação" placeholder="Explique o que aconteceu e como podemos ajudar." placeholderTextColor={colors.textSubtle} multiline textAlignVertical="top" style={styles.textarea} />
          </View>

          <View style={styles.privacy}>
            <Ionicons name="shield-checkmark-outline" color={accentColor} size={20} />
            <Text style={styles.privacyText}>Não inclua senhas, tokens, nomes de pacientes, registros emocionais ou conteúdo de sessões.</Text>
          </View>
          <Text style={styles.contact}>Ao enviar, você autoriza o contato da equipe pelo e-mail da sua conta: {user?.email ?? "e-mail cadastrado"}.</Text>
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy || !valid }} disabled={busy || !valid} onPress={() => void submit()} style={[styles.button, { backgroundColor: accentColor }, (busy || !valid) && styles.disabled]}>
            {busy ? <ActivityIndicator size="small" color={colors.textOnAction} /> : <><Text style={styles.buttonText}>Enviar solicitação</Text><Ionicons name="arrow-forward" color={colors.textOnAction} size={18} /></>}
          </Pressable>
          <Text style={styles.footnote}>O envio usa o canal de feedback autenticado do Acolira. Nesta etapa, não há acompanhamento de tickets dentro do aplicativo.</Text>
        </View>
      )}
    </Screen>
  );
}
const styles = StyleSheet.create({
  header: { flexDirection: "row", gap: 13, alignItems: "center", marginBottom: 25 },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "800", color: colors.text },
  title: { fontSize: 25, lineHeight: 32, fontWeight: "800", color: colors.text, letterSpacing: -0.5 },
  subtitle: { color: colors.textMuted, fontSize: 14, lineHeight: 21, marginBottom: 8 },
  form: { gap: 18, paddingBottom: spacing.lg },
  field: { gap: 9 },
  fieldHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  label: { fontSize: 13, fontWeight: "800", color: colors.text },
  count: { fontSize: 11, color: colors.textSubtle },
  options: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  chip: { minHeight: 42, justifyContent: "center", paddingHorizontal: 13, paddingVertical: 9, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipText: { color: colors.text, fontWeight: "600", fontSize: 12.5 },
  input: { minHeight: 50, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15, color: colors.text },
  textarea: { minHeight: 152, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 14, paddingVertical: 13, fontSize: 14, lineHeight: 21, color: colors.text },
  privacy: { flexDirection: "row", gap: 10, borderRadius: radius.md, backgroundColor: colors.primaryFaint, padding: 14 },
  privacyText: { flex: 1, color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  contact: { color: colors.textMuted, fontSize: 12, lineHeight: 19 },
  error: { color: colors.danger, fontSize: 13, lineHeight: 19 },
  button: { minHeight: 49, borderRadius: radius.md, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 15 },
  disabled: { opacity: 0.5 },
  buttonText: { color: colors.textOnAction, fontSize: 14, fontWeight: "800" },
  footnote: { color: colors.textSubtle, fontSize: 11, lineHeight: 17 },
  success: { alignItems: "center", gap: 15, paddingTop: 55 },
  successIcon: { width: 78, height: 78, borderRadius: 39, justifyContent: "center", alignItems: "center" },
  successTitle: { color: colors.text, fontSize: 23, fontWeight: "800" },
  successText: { color: colors.textMuted, fontSize: 14, lineHeight: 22, textAlign: "center" },
});
