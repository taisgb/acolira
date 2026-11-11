import { useProfessionalVisualTheme } from "@/features/professional-space/model/use-professional-visual-theme";
import { PatientSubscreenHeader, ThemePending } from "@/features/professional/patients/components/PatientSubscreen";
import { PatientActivities } from "@/features/professional/tools/components/PatientActivities";
import { ToolPickerSheet } from "@/features/professional/tools/components/ToolPickerSheet";
import { api } from "@/lib/api";
import type { Entitlements, ToolCatalogItem } from "@/lib/types";
import { Screen } from "@/shared/ui";
import { colors, radius, spacing } from "@/theme/tokens";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";

/** Tela 5 — Atividades terapêuticas. Reaproveita PatientActivities e a indicação da Biblioteca. */
export default function PatientToolsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useProfessionalVisualTheme();
  const [canAssign, setCanAssign] = useState(false);
  const [tools, setTools] = useState<ToolCatalogItem[]>([]);
  const [picker, setPicker] = useState(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    setCanAssign(false);
    // A ação só aparece com entitlement; o backend revalida plano, vínculo e ferramenta ao indicar.
    void api<Entitlements>("/subscriptions/me/entitlements").then(async ents => {
      if (!active || ents.THERAPEUTIC_LIBRARY !== true) return;
      const catalog = await api<ToolCatalogItem[]>("/therapeutic-tools").catch(() => [] as ToolCatalogItem[]);
      if (!active) return;
      setTools(catalog.filter(tool => tool.definition.category === "THERAPEUTIC"));
      setCanAssign(true);
    }).catch(() => {});
    return () => { active = false; };
  }, []));

  if (!theme.ready) return <ThemePending/>;
  const accent = theme.strong, soft = theme.soft;

  return <Screen>
    <PatientSubscreenHeader title="Atividades terapêuticas" subtitle="Ferramentas e exercícios indicados para apoiar o processo terapêutico." accent={accent} onBack={() => router.back()}/>
    {id ? <PatientActivities patientId={id}/> : null}
    {canAssign && id ? <Pressable accessibilityRole="button" onPress={() => setPicker(true)} style={({ pressed }) => [styles.action, { backgroundColor: accent }, pressed && styles.pressed]}>
      <Ionicons name="add" size={20} color={colors.textOnAction}/><Text style={styles.actionText}>Indicar atividade</Text>
    </Pressable> : null}
    <ToolPickerSheet visible={picker} tools={tools} accent={accent} soft={soft} onClose={() => setPicker(false)} onSelect={tool => {
      setPicker(false);
      if (id) router.push({ pathname: "/patients/[id]/assign", params: { id, toolVersionId: tool.toolVersionId } });
    }}/>
  </Screen>;
}

const styles = StyleSheet.create({
  action: { minHeight: 50, borderRadius: radius.md, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs },
  actionText: { color: colors.textOnAction, fontSize: 15, fontWeight: "800" },
  pressed: { opacity: 0.78 },
});
