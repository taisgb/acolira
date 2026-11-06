import { StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors, radius, spacing } from "@/theme/tokens";
import type { SpacePalette } from "@/features/professional-space/model/professional-space";

type Props = {
  disabled?: boolean;
  onReady(wav: ArrayBuffer, durationSeconds: number): Promise<void>;
  mode?: "default" | "session";
  palette?: SpacePalette;
  onStatusChange?(status: "idle" | "recording" | "draft" | "sending"): void;
};

export function VoiceNoteRecorder(_props: Props) {
  return (
    <View style={styles.wrap}>
      <View style={styles.icon}>
        <Ionicons name="mic-outline" size={18} color={colors.primary} />
      </View>
      <View style={styles.copy}>
        <Text style={styles.title}>Gravar áudio</Text>
        <Text style={styles.text}>
          A gravação é validada no aplicativo instalado. Áudio de até 1 minuto.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primaryFaint,
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "700",
  },
  text: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
  },
});
