import type { ComponentProps } from "react";
import { StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors, radius, spacing } from "@/theme/tokens";

export function ProfessionalMetricCard({ label, value, icon }: {
  label: string;
  value: string | number;
  icon: ComponentProps<typeof Ionicons>["name"];
}) {
  return <View style={styles.card} accessible accessibilityLabel={`${label}: ${value}`}>
    <Ionicons name={icon} color={colors.primary} size={19} />
    <Text style={styles.value} allowFontScaling>{value}</Text>
    <Text style={styles.label}>{label}</Text>
  </View>;
}

const styles = StyleSheet.create({
  card: { flex: 1, minWidth: 90, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.primaryFaint, gap: 5 },
  value: { fontSize: 25, fontWeight: "800", color: colors.text },
  label: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
});
