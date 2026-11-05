import type { ReactNode } from "react";
import { Pressable, Text } from "react-native";
import { styles } from "./styles";

export function Button({
  children,
  onPress,
  disabled,
  variant = "primary",
  compact = false,
  accentColor,
}: {
  children: ReactNode;
  onPress(): void;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "danger";
  compact?: boolean;
  accentColor?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        variant === "secondary" && styles.secondaryButton,
        variant === "danger" && styles.dangerButton,
        variant === "primary" && accentColor ? { backgroundColor: accentColor } : null,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <Text style={[styles.buttonText, variant === "secondary" && styles.secondaryButtonText, variant === "secondary" && accentColor ? { color: accentColor } : null]}>{children}</Text>
    </Pressable>
  );
}
