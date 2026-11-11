import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { PatientPhotoAvatar } from "@/features/patient/profile/components/PatientPhotoAvatar";
import type { PatientSummary } from "@/lib/types";
import { colors, spacing } from "@/theme/tokens";

export function ProfessionalPatientRow({ patient, description, onPress, photoAvailable = false }: {
  patient: PatientSummary;
  description: string;
  onPress: () => void;
  photoAvailable?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${patient.displayName}. ${description}`}
      onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <PatientPhotoAvatar displayName={patient.displayName} size={44}
        path={`/psychologist/patients/${patient.id}/photo`} available={photoAvailable} />
      <View style={styles.copy}>
        <Text style={styles.title} numberOfLines={1}>{patient.displayName}</Text>
        <Text style={styles.description} numberOfLines={2}>{description}</Text>
      </View>
      <Ionicons name="chevron-forward" color={colors.primary} size={20} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 72, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  copy: { flex: 1, gap: 3 },
  title: { fontSize: 15, fontWeight: "700", color: colors.text },
  description: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
  pressed: { opacity: 0.72 },
});
