import { useState } from "react";
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { VoiceNoteRecorder } from "@/features/patient/session-notes/components/VoiceNoteRecorder";
import type { SpacePalette } from "@/features/professional-space/model/professional-space";
import { composerReminder, type SharingStatus } from "@/features/patient/session-notes/model/sharing-notice";
import { colors } from "@/theme/tokens";

type ComposerMode = "TEXT" | "AUDIO";

type Props = {
  initialMode?: ComposerMode;
  palette: SpacePalette;
  content: string;
  saving: boolean;
  error: string;
  canCreateAudio: boolean;
  onChangeContent(value: string): void;
  onSave(): Promise<void>;
  /** Situação do vínculo, para o lembrete de compartilhamento. Ausente = texto neutro. */
  sharingStatus?: SharingStatus;
  recipientName?: string | null;
  onClose(): void;
  onAudioReady(wav: ArrayBuffer, durationSeconds: number): Promise<void>;
};

//Essa é apenas uma apresentação. Os callbacks existentes permanecem como a única fonte de verdade para autorização,
// gravações idempotentes, segurança de áudio e capacidades do servidor.

export function SessionComposer({
  palette, content, saving, error, canCreateAudio, onChangeContent, onSave, onClose, onAudioReady, initialMode = 'TEXT', sharingStatus = 'error', recipientName,
}: Props) {
  const [mode, setMode] = useState<ComposerMode>(initialMode);
  const [audioBusy, setAudioBusy] = useState(false);

  function requestClose() {
    if (saving || audioBusy) return;
    if (mode === "AUDIO") {
      Alert.alert("Sair da gravação?", "A gravação em andamento será descartada.", [
        { text: "Continuar", style: "cancel" },
        { text: "Sair", style: "destructive", onPress: onClose },
      ]);
      return;
    }
    if (content.trim()) {
      Alert.alert("Descartar anotação?", "O texto ainda não foi salvo.", [
        { text: "Continuar escrevendo", style: "cancel" },
        { text: "Descartar", style: "destructive", onPress: onClose },
      ]);
      return;
    }
    onClose();
  }

  function changeMode(next: ComposerMode) {
    if (saving || audioBusy || next === mode || (next === "AUDIO" && !canCreateAudio)) return;
    if (mode === "AUDIO") {
      Alert.alert("Trocar de opção?", "Uma gravação em andamento será descartada.", [
        { text: "Continuar gravando", style: "cancel" },
        { text: "Trocar", style: "destructive", onPress: () => setMode(next) },
      ]);
      return;
    }
    setMode(next);
  }

  async function handleAudio(wav: ArrayBuffer, durationSeconds: number) {
    setAudioBusy(true);
    try {
      await onAudioReady(wav, durationSeconds);
    } finally {
      setAudioBusy(false);
    }
  }

  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={requestClose}>
      <SafeAreaView style={styles.safe} edges={["top", "bottom", "left", "right"]}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fechar novo assunto"
            disabled={audioBusy || saving}
            onPress={requestClose}
            style={({ pressed }) => [styles.back, { backgroundColor: palette.faint }, pressed && styles.pressed]}
          >
            <Ionicons name="arrow-back" size={22} color={palette.strong} />
          </Pressable>
          <Text accessibilityRole="header" style={styles.headerText}>Novo assunto</Text>
          <View style={styles.headerSpacer} />
        </View>

        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
          >
            <View style={[styles.segment, { backgroundColor: palette.faint, borderColor: palette.border }]}>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === "TEXT" }}
                onPress={() => changeMode("TEXT")}
                disabled={saving || audioBusy}
                style={({ pressed }) => [styles.segmentTab, mode === "TEXT" && { backgroundColor: palette.strong }, pressed && styles.pressed]}
              >
                <Ionicons name="document-text-outline" size={18} color={mode === "TEXT" ? colors.textOnAction : palette.strong} />
                <Text style={[styles.segmentLabel, { color: mode === "TEXT" ? colors.textOnAction : colors.text }]}>Anotação</Text>
              </Pressable>
              <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: mode === "AUDIO" }}
                  accessibilityLabel={canCreateAudio ? "Escolher gravação de áudio" : "Gravação de áudio indisponível"}
                  onPress={() => changeMode("AUDIO")}
                  disabled={saving || audioBusy || !canCreateAudio}
                  style={({ pressed }) => [styles.segmentTab, mode === "AUDIO" && { backgroundColor: palette.strong }, !canCreateAudio && styles.disabled, pressed && styles.pressed]}
                >
                  <Ionicons name="mic-outline" size={19} color={mode === "AUDIO" ? colors.textOnAction : palette.strong} />
                  <Text style={[styles.segmentLabel, { color: mode === "AUDIO" ? colors.textOnAction : colors.text }]}>Áudio</Text>
                </Pressable>
            </View>

            {error ? <Text accessibilityLiveRegion="polite" style={styles.errorText}>{error}</Text> : null}
            {!canCreateAudio && mode === "TEXT" ? (
              <Text style={styles.capabilityHint}>Gravação de áudio indisponível para esta conta no momento.</Text>
            ) : null}

            {mode === "TEXT" ? (
              <View style={styles.textEditor}>
                <Text style={styles.prompt}>O que você quer lembrar de conversar na próxima sessão?</Text>
                <TextInput
                  accessibilityLabel="Anotação para a próxima sessão"
                  multiline
                  value={content}
                  onChangeText={onChangeContent}
                  maxLength={10000}
                  autoComplete="off"
                  autoCorrect={false}
                  importantForAutofill="no"
                  placeholder="Escreva aqui o que deseja abordar na terapia..."
                  placeholderTextColor={colors.textMuted}
                  selectionColor={palette.strong}
                  textAlignVertical="top"
                  style={[styles.input, { borderColor: palette.border }]}
                />
                <View style={styles.counterRow}>
                  <Ionicons name="information-circle-outline" size={17} color={palette.strong} />
                  <Text style={styles.counterText}>{composerReminder("TEXT", sharingStatus, recipientName)}</Text>
                </View>
              </View>
            ) : (
              <View style={styles.audioEditor}>
                <View style={[styles.micHalo, { backgroundColor: palette.faint }]}>
                  <View style={[styles.micCenter, { backgroundColor: palette.soft }]}>
                    <Ionicons name="mic-outline" size={48} color={palette.strong} />
                  </View>
                </View>
                <Text style={styles.audioTitle}>Gravação para a sessão</Text>
                <Text style={styles.audioDescription}>Grave um áudio de até 1 minuto.</Text>
                <View style={[styles.audioRecorderFrame, { borderColor: palette.border }]}>
                  <VoiceNoteRecorder disabled={saving || audioBusy} onReady={handleAudio} />
                </View>
                <Text style={styles.audioNotice}>{composerReminder("AUDIO", sharingStatus, recipientName)}</Text>
              </View>
            )}
          </ScrollView>
          {mode === "TEXT" ? (
            <View style={styles.footer}>
              <Pressable
                accessibilityRole="button"
                onPress={requestClose}
                disabled={saving || audioBusy}
                style={({ pressed }) => [styles.secondaryButton, { borderColor: palette.border }, pressed && styles.pressed]}
              >
                <Text style={[styles.secondaryText, { color: palette.strong }]}>Cancelar</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => void onSave()}
                disabled={saving || !content.trim()}
                style={({ pressed }) => [styles.primaryButton, { backgroundColor: palette.strong }, (saving || !content.trim()) && styles.disabled, pressed && styles.pressed]}
              >
                <Text style={styles.primaryText}>{saving ? "Salvando…" : "Salvar assunto"}</Text>
              </Pressable>
            </View>
          ) : null}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  errorText: { color: "#A72F39", fontSize: 13, lineHeight: 20 },
  capabilityHint: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  flex: { flex: 1 },
  header: { minHeight: 64, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  back: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 22 },
  headerText: { color: colors.text, fontSize: 17, fontWeight: "700" },
  headerSpacer: { width: 42 },
  content: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 20, gap: 22 },
  segment: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderRadius: 999, padding: 5 },
  segmentTab: { flex: 1, minHeight: 43, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 999 },
  segmentLabel: { fontSize: 14, fontWeight: "700" },
  textEditor: { flex: 1, gap: 15 },
  prompt: { fontSize: 15, fontWeight: "600", lineHeight: 23, color: colors.text },
  input: { minHeight: 255, borderWidth: 1, borderRadius: 22, padding: 17, color: colors.text, backgroundColor: colors.surface, fontSize: 16, lineHeight: 24 },
  counterRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  counterText: { flex: 1, color: colors.textMuted, fontSize: 12, lineHeight: 19 },
  audioEditor: { flex: 1, alignItems: "center", paddingTop: 38, gap: 10 },
  micHalo: { width: 132, height: 132, borderRadius: 70, justifyContent: "center", alignItems: "center", marginBottom: 11 },
  micCenter: { width: 99, height: 99, borderRadius: 50, justifyContent: "center", alignItems: "center" },
  audioTitle: { fontSize: 21, fontWeight: "700", color: colors.text, textAlign: "center" },
  audioDescription: { fontSize: 14, lineHeight: 22, color: colors.textMuted, textAlign: "center" },
  audioRecorderFrame: { alignSelf: "stretch", borderWidth: 1, borderRadius: 22, padding: 6, backgroundColor: colors.surface, marginTop: 16 },
  audioNotice: { color: colors.textMuted, fontSize: 12, lineHeight: 19, textAlign: "center", paddingHorizontal: 12, marginTop: 10 },
  footer: { flexDirection: "row", gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 12, backgroundColor: colors.background },
  secondaryButton: { flex: 1, minHeight: 50, borderWidth: 1, borderRadius: 999, backgroundColor: colors.surface, justifyContent: "center", alignItems: "center" },
  primaryButton: { flex: 1.25, minHeight: 50, borderRadius: 999, justifyContent: "center", alignItems: "center" },
  secondaryText: { fontSize: 14, fontWeight: "700" },
  primaryText: { color: colors.textOnAction, fontSize: 14, fontWeight: "700" },
  pressed: { opacity: 0.78 },
  disabled: { opacity: 0.45 },
});
