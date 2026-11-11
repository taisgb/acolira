import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors, radius, spacing } from "@/theme/tokens";

type IconName = ComponentProps<typeof Ionicons>["name"];

export function ProfessionalActionCard({
  icon, title, description, onPress, meta, prominent = false,
}: {
  icon: IconName;
  title: string;
  description: string;
  onPress: () => void;
  meta?: string;
  prominent?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${description}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, prominent && styles.prominent, pressed && styles.pressed]}
    >
      <View style={[styles.icon, prominent && styles.prominentIcon]}>
        <Ionicons name={icon} size={22} color={colors.primary} />
      </View>
      <View style={styles.copy}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{description}</Text>
        {meta ? <Text style={styles.meta}>{meta}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={19} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { minHeight: 78, padding: spacing.md, flexDirection: "row", alignItems: "center", gap: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface },
  prominent: { backgroundColor: colors.primaryFaint, borderColor: colors.primarySoft },
  icon: { width: 46, height: 46, borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: colors.primaryFaint },
  prominentIcon: { backgroundColor: colors.surface },
  copy: { flex: 1, gap: 3 },
  title: { color: colors.text, fontSize: 15, fontWeight: "700" },
  description: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  meta: { color: colors.primary, fontSize: 11, fontWeight: "700", marginTop: 2 },
  pressed: { opacity: 0.74 },
});
