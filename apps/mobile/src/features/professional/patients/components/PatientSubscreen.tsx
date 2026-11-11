import Ionicons from "@expo/vector-icons/Ionicons";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, spacing } from "@/theme/tokens";

/** Cabeçalho comum das subtelas do paciente: voltar preserva a pilha do fluxo Pacientes. */
export function PatientSubscreenHeader({ title, subtitle, accent, onBack, backLabel = "Voltar", right }: {
  title: string;
  subtitle?: string;
  accent: string;
  onBack(): void;
  backLabel?: string;
  right?: ReactNode;
}) {
  return <View style={styles.wrap}>
    <View style={styles.row}>
      <Pressable accessibilityRole="button" accessibilityLabel={backLabel} hitSlop={8} onPress={onBack} style={styles.back}>
        <Ionicons name="chevron-back" size={22} color={accent}/>
      </Pressable>
      <Text style={styles.title} accessibilityRole="header" numberOfLines={2}>{title}</Text>
      {right ?? null}
    </View>
    {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
  </View>;
}

/** Espaço neutro enquanto a paleta autorizada é confirmada, evitando flash de cor. */
export function ThemePending() {
  return <View style={styles.pending}/>;
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.xs, minHeight: 44 },
  back: { width: 40, height: 44, alignItems: "flex-start", justifyContent: "center", marginLeft: -6 },
  title: { flex: 1, fontSize: 22, lineHeight: 28, fontWeight: "700", color: colors.text },
  subtitle: { fontSize: 13, lineHeight: 19, color: colors.textMuted },
  pending: { flex: 1, backgroundColor: colors.background },
});
