import { useEffect, useRef, type PropsWithChildren, type ReactNode } from "react";
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type DimensionValue,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, radius, spacing } from "@/theme/tokens";

export function Screen({ children, scroll = true }: PropsWithChildren<{ scroll?: boolean }>) {
  const content = scroll ? (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={styles.content}>{children}</View>
  );
  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        {content}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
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

export function Card({ children, muted = false }: PropsWithChildren<{ muted?: boolean }>) {
  return <View style={[styles.card, muted && styles.cardMuted]}>{children}</View>;
}

export function SectionHeader({ title, action, onAction, accentColor }: { title: string; action?: string; onAction?: () => void; accentColor?: string }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action && onAction ? (
        <Pressable accessibilityRole="button" hitSlop={8} onPress={onAction}>
          <Text style={[styles.sectionAction, accentColor ? { color: accentColor } : null]}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Field(props: TextInputProps & { label: string }) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput placeholderTextColor={colors.textMuted} {...props} style={[styles.input, props.style]} />
    </View>
  );
}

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

export function TextButton({ children, onPress, disabled, danger = false, accentColor }: { children: ReactNode; onPress(): void; disabled?: boolean; danger?: boolean; accentColor?: string }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} hitSlop={8} style={({ pressed }) => [styles.textButton, pressed && styles.pressed, disabled && styles.disabled]}>
      <Text style={[styles.textButtonText, !danger && accentColor ? { color: accentColor } : null, danger && styles.textButtonDanger]}>{children}</Text>
    </Pressable>
  );
}


export function Skeleton({
  height = 16,
  width = "100%",
  style,
}: {
  height?: number;
  width?: DimensionValue;
  style?: StyleProp<ViewStyle>;
}) {
  const opacity = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.9, duration: 700, useNativeDriver: Platform.OS !== "web" }),
        Animated.timing(opacity, { toValue: 0.45, duration: 700, useNativeDriver: Platform.OS !== "web" }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [opacity]);

  return <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.skeleton, { height, width, opacity }, style]} />;
}

export function Loading() {
  return <View style={styles.center}><ActivityIndicator color={colors.primary} /><Text style={styles.muted}>Carregando…</Text></View>;
}

export function Empty({ title, description }: { title: string; description: string }) {
  return <Card muted><Text style={styles.cardTitle}>{title}</Text><Text style={styles.muted}>{description}</Text></Card>;
}

export function ErrorText({ message }: { message: string }) {
  return <Text accessibilityRole="alert" style={styles.error}>{message}</Text>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xl + 12, gap: spacing.md },
  brand: { fontSize: 24, fontWeight: "700", color: colors.primary, letterSpacing: -0.8 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: "700", color: colors.text, letterSpacing: -0.7 },
  subtitle: { fontSize: 15, lineHeight: 22, color: colors.textMuted },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
    shadowColor: "#15352E",
    shadowOpacity: 0.035,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 1,
  },
  cardMuted: { backgroundColor: colors.surfaceMuted, borderColor: "transparent", shadowOpacity: 0, elevation: 0 },
  cardTitle: { fontSize: 16, lineHeight: 21, fontWeight: "600", color: colors.text },
  muted: { fontSize: 14, lineHeight: 20, color: colors.textMuted },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md, marginTop: spacing.xs },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: "700", letterSpacing: -0.25 },
  sectionAction: { color: colors.primary, fontSize: 13, fontWeight: "700" },
  fieldWrap: { gap: spacing.xs },
  label: { fontSize: 13, fontWeight: "600", color: colors.text },
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: 14, paddingVertical: 11, backgroundColor: colors.surface, color: colors.text, fontSize: 16 },
  button: { minHeight: 48, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.md, backgroundColor: colors.primary },
  buttonCompact: { alignSelf: "flex-start", minHeight: 42, paddingHorizontal: spacing.lg },
  secondaryButton: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  dangerButton: { backgroundColor: colors.danger },
  buttonText: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },
  secondaryButtonText: { color: colors.primary },
  textButton: { minHeight: 36, justifyContent: "center", alignSelf: "flex-start" },
  textButtonText: { color: colors.primary, fontWeight: "700", fontSize: 14 },
  textButtonDanger: { color: colors.danger },
  pressed: { opacity: 0.84, transform: [{ scale: 0.985 }] },
  disabled: { opacity: 0.42 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.sm, padding: spacing.lg },
  skeleton: { borderRadius: radius.sm, backgroundColor: colors.surfaceMuted },
  error: { color: colors.danger, fontSize: 14, lineHeight: 20 },
});

export const uiStyles = styles;
