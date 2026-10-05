import type { PropsWithChildren, ReactNode } from "react";
import { ActivityIndicator, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { colors, radius, spacing } from "@/theme/tokens";

export function Screen({ children, scroll = true }: PropsWithChildren<{ scroll?: boolean }>) {
  const content = scroll ? <ScrollView contentContainerStyle={styles.content}>{children}</ScrollView> : <View style={styles.content}>{children}</View>;
  return <SafeAreaView style={styles.safe}>{content}</SafeAreaView>;
}

export function Brand() {
  return <Text style={styles.brand}>acolira</Text>;
}

export function Title({ children }: PropsWithChildren) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Subtitle({ children }: PropsWithChildren) {
  return <Text style={styles.subtitle}>{children}</Text>;
}

export function Card({ children }: PropsWithChildren) {
  return <View style={styles.card}>{children}</View>;
}

export function Field(props: TextInputProps & { label: string }) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput placeholderTextColor={colors.textMuted} {...props} style={[styles.input, props.style]} />
    </View>
  );
}

export function Button({ children, onPress, disabled, variant = "primary" }: { children: ReactNode; onPress(): void; disabled?: boolean; variant?: "primary" | "secondary" | "danger" }) {
  return (
    <Pressable disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.button, variant === "secondary" && styles.secondaryButton, variant === "danger" && styles.dangerButton, pressed && styles.pressed, disabled && styles.disabled]}>
      <Text style={[styles.buttonText, variant === "secondary" && styles.secondaryButtonText]}>{children}</Text>
    </Pressable>
  );
}

export function Loading() {
  return <View style={styles.center}><ActivityIndicator color={colors.primary} /><Text style={styles.muted}>Carregando…</Text></View>;
}

export function Empty({ title, description }: { title: string; description: string }) {
  return <Card><Text style={styles.cardTitle}>{title}</Text><Text style={styles.muted}>{description}</Text></Card>;
}

export function ErrorText({ message }: { message: string }) {
  return <Text accessibilityRole="alert" style={styles.error}>{message}</Text>;
}


const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, padding: spacing.lg, gap: spacing.md },
  brand: { fontSize: 25, fontWeight: "700", color: colors.primary, letterSpacing: -0.8 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: "700", color: colors.text, letterSpacing: -0.7 },
  subtitle: { fontSize: 16, lineHeight: 23, color: colors.textMuted },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  cardTitle: { fontSize: 17, fontWeight: "600", color: colors.text },
  muted: { fontSize: 14, lineHeight: 20, color: colors.textMuted },
  fieldWrap: { gap: spacing.xs },
  label: { fontSize: 14, fontWeight: "600", color: colors.text },
  input: { minHeight: 50, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: colors.surface, color: colors.text, fontSize: 16 },
  button: { minHeight: 50, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.md, backgroundColor: colors.primary },
  secondaryButton: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.primary },
  dangerButton: { backgroundColor: colors.danger },
  buttonText: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },
  secondaryButtonText: { color: colors.primary },
  pressed: { opacity: 0.82 },
  disabled: { opacity: 0.45 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.sm, padding: spacing.lg },
  error: { color: colors.danger, fontSize: 14, lineHeight: 20 },
});

export const uiStyles = styles;
