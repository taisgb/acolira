import { libraryMobileIcon } from "@/features/tools/model/library-objectives";
import type { ToolCatalogItem } from "@/lib/types";
import { colors, radius, spacing } from "@/theme/tokens";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";

/** Seleção curta da ferramenta da Biblioteca; a configuração segue na tela de indicação existente. */
export function ToolPickerSheet({ visible, tools, accent, soft, onSelect, onClose }: {
  visible: boolean;
  tools: ToolCatalogItem[];
  accent: string;
  soft: string;
  onSelect(tool: ToolCatalogItem): void;
  onClose(): void;
}) {
  const { height } = useWindowDimensions();
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
    <View style={styles.root}>
      <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Fechar seleção de atividade" onPress={onClose}/>
      <View style={[styles.sheet, { maxHeight: height * 0.78 }]} accessibilityViewIsModal>
        <View style={styles.handle}/>
        <Text style={styles.title} accessibilityRole="header">Indicar atividade</Text>
        <Text style={styles.hint}>Escolha uma ferramenta da Biblioteca. Você revisa a configuração antes de confirmar.</Text>
        {tools.length === 0 ? <Text style={styles.hint}>Nenhuma ferramenta disponível para indicação no momento.</Text> : <ScrollView contentContainerStyle={styles.list}>
          {tools.map(tool => <Pressable key={tool.toolVersionId} accessibilityRole="button" onPress={() => onSelect(tool)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <View style={[styles.icon, { backgroundColor: soft }]}><Ionicons name={libraryMobileIcon(tool.definition.code, tool.definition.name)} size={19} color={accent}/></View>
            <View style={styles.copy}><Text style={styles.name}>{tool.definition.name}</Text><Text numberOfLines={2} style={styles.meta}>{tool.definition.description}</Text></View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted}/>
          </Pressable>)}
        </ScrollView>}
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(18,31,27,.42)" },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: spacing.lg, paddingTop: 12, paddingBottom: 34, gap: spacing.sm },
  handle: { alignSelf: "center", width: 38, height: 5, borderRadius: 3, backgroundColor: colors.border },
  title: { fontSize: 19, fontWeight: "800", color: colors.text },
  hint: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
  list: { gap: 2, paddingTop: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 64, paddingVertical: spacing.xs },
  icon: { width: 38, height: 38, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  copy: { flex: 1, gap: 2 },
  name: { fontSize: 14, fontWeight: "700", color: colors.text },
  meta: { fontSize: 11, lineHeight: 15, color: colors.textMuted },
  pressed: { opacity: 0.72 },
});
