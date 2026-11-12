import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { SpacePalette } from "@/features/professional-space/model/professional-space";
import { colors } from "@/theme/tokens";

type IconName = ComponentProps<typeof Ionicons>["name"];
type Props = {
  label: string;
  onPress(): void;
  palette: SpacePalette;
  icon?: IconName;
  variant?: "primary" | "outline" | "ghost" | "danger";
  disabled?: boolean;
  compact?: boolean;
  flex?: boolean;
  accessibilityLabel?: string;
};

// A mesma geometria para ações na lista, na anotação e na gravação.
// A paleta é fornecida pelo contexto do Espaço Profissional; sem personalização,
// o provider já retorna as cores oficiais do Acolira.
export function SessionActionButton({
  label,
  onPress,
  palette,
  icon,
  variant = "primary",
  disabled = false,
  compact = false,
  flex = false,
  accessibilityLabel,
}: Props) {
  const primary = variant === "primary";
  const ghost = variant === "ghost";
  const danger = variant === "danger";
  const foreground = primary ? colors.textOnAction : danger ? colors.danger : palette.strong;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact && styles.compact,
        flex && styles.flex,
        primary ? { backgroundColor: pressed ? palette.pressed : palette.strong, borderColor: palette.strong } :
          ghost ? { backgroundColor: pressed ? palette.faint : "transparent", borderColor: "transparent" } :
          danger ? { backgroundColor: pressed ? colors.dangerSoft : colors.surface, borderColor: colors.dangerSoft } :
            { backgroundColor: pressed ? palette.faint : colors.surface, borderColor: palette.border },
        disabled && styles.disabled,
      ]}
    >
      <View style={styles.content}>
        {icon ? <Ionicons name={icon} size={compact ? 17 : 20} color={foreground} /> : null}
        <Text style={[styles.label, compact && styles.labelCompact, { color: foreground }]} numberOfLines={2}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    borderWidth: 1,
    borderRadius: 999,
    minHeight: 52,
    minWidth: 0,
    paddingHorizontal: 20,
    justifyContent: "center",
    alignItems: "center",
  },
  compact: { minHeight: 45, paddingHorizontal: 14 },
  flex: { flex: 1 },
  content: { flexDirection: "row", gap: 8, justifyContent: "center", alignItems: "center", minWidth: 0 },
  label: { fontSize: 15, fontWeight: "700", textAlign: "center", lineHeight: 20 },
  labelCompact: { fontSize: 13, lineHeight: 18 },
  disabled: { opacity: 0.43 },
});
