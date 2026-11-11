import Ionicons from "@expo/vector-icons/Ionicons";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { CARE_PERIODS, periodLabel, type CarePeriod } from "@/features/professional/patients/model/period";
import { colors, radius, spacing } from "@/theme/tokens";

/** Bottom sheet curto para seleção de período. Não carrega dados clínicos. */
export function PeriodSheet({ visible, value, accent, soft, onSelect, onClose }: {
  visible: boolean;
  value: CarePeriod;
  accent: string;
  soft: string;
  onSelect(period: CarePeriod): void;
  onClose(): void;
}) {
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
    <View style={styles.root}>
      <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Fechar seleção de período" onPress={onClose}/>
      <View style={styles.sheet} accessibilityViewIsModal>
        <View style={styles.handle}/>
        <Text style={styles.title} accessibilityRole="header">Período</Text>
        <Text style={styles.hint}>Somente registros autorizados pelo vínculo e pelo consentimento de histórico são considerados.</Text>
        <View style={styles.options}>
          {CARE_PERIODS.map(period => {
            const selected = period === value;
            return <Pressable key={String(period)} accessibilityRole="radio" accessibilityState={{ selected }} onPress={() => { onSelect(period); onClose(); }} style={({ pressed }) => [styles.option, selected && { backgroundColor: soft }, pressed && styles.pressed]}>
              <Text style={[styles.optionText, selected && { color: accent }]}>{periodLabel(period)}</Text>
              {selected ? <Ionicons name="checkmark" size={20} color={accent}/> : null}
            </Pressable>;
          })}
        </View>
      </View>
    </View>
  </Modal>;
}

/** Gatilho discreto que abre o seletor de período. */
export function PeriodButton({ value, accent, onPress }: { value: CarePeriod; accent: string; onPress(): void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`Período: ${periodLabel(value)}. Alterar período`} onPress={onPress} style={({ pressed }) => [styles.trigger, pressed && styles.pressed]}>
    <Ionicons name="calendar-outline" size={18} color={accent}/>
    <Text style={styles.triggerLabel}>Período</Text>
    <Text style={styles.triggerValue}>{periodLabel(value)}</Text>
    <Ionicons name="chevron-down" size={16} color={colors.textMuted}/>
  </Pressable>;
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(18,31,27,.42)" },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: spacing.lg, paddingTop: 12, paddingBottom: 38, gap: spacing.sm },
  handle: { alignSelf: "center", width: 38, height: 5, borderRadius: 3, backgroundColor: colors.border },
  title: { fontSize: 19, fontWeight: "800", color: colors.text },
  hint: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
  options: { gap: 4, paddingTop: spacing.xs },
  option: { minHeight: 50, borderRadius: radius.md, paddingHorizontal: spacing.md, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  optionText: { fontSize: 15, color: colors.text, fontWeight: "600" },
  trigger: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  triggerLabel: { fontSize: 13, fontWeight: "700", color: colors.text },
  triggerValue: { flex: 1, textAlign: "right", fontSize: 13, color: colors.textMuted },
  pressed: { opacity: 0.72 },
});
