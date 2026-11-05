import type { ReactNode } from "react";
import { Pressable, Text } from "react-native";
import { styles } from "./styles";

export function TextButton({ children, onPress, disabled, danger = false, accentColor }: { children: ReactNode; onPress(): void; disabled?: boolean; danger?: boolean; accentColor?: string }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} hitSlop={8} style={({ pressed }) => [styles.textButton, pressed && styles.pressed, disabled && styles.disabled]}>
      <Text style={[styles.textButtonText, !danger && accentColor ? { color: accentColor } : null, danger && styles.textButtonDanger]}>{children}</Text>
    </Pressable>
  );
}
