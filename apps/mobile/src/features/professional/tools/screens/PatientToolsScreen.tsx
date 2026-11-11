import { useProfessionalVisualTheme } from "@/features/professional-space/model/use-professional-visual-theme";
import { PatientSubscreenHeader, ThemePending } from "@/features/professional/patients/components/PatientSubscreen";
import { PatientActivities } from "@/features/professional/tools/components/PatientActivities";
import { ToolPickerSheet } from "@/features/professional/tools/components/ToolPickerSheet";
import { api } from "@/lib/api";
import type { Entitlements, ToolCatalogItem } from "@/lib/types";
import { ErrorText, Screen, TextButton } from "@/shared/ui";
import { BILLING_ROUTE, featureAccess, PLAN_NOTICES, type FeatureAccess } from "@/features/professional/model/plan-availability";
import { colors, radius, spacing } from "@/theme/tokens";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

/** Tela 5 — Atividades terapêuticas. Reaproveita PatientActivities e a indicação da Biblioteca. */
export default function PatientToolsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useProfessionalVisualTheme();
  const [access, setAccess] = useState<FeatureAccess | "loading">("loading");
  const [tools, setTools] = useState<ToolCatalogItem[]>([]);
  const [picker, setPicker] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(useCallback(() => {
    let active = true;
    setAccess("loading");
    // O backend revalida plano, vínculo e ferramenta ao indicar; aqui só se explica o estado.
    void (async () => {
      try {
        const ents = await api<Entitlements>("/subscriptions/me/entitlements");
        const state = featureAccess(ents, "THERAPEUTIC_LIBRARY");
        if (state === "available") {
          const catalog = await api<ToolCatalogItem[]>("/therapeutic-tools");
          if (!active) return;
          setTools(catalog.filter(tool => tool.definition.category === "THERAPEUTIC"));
        }
        if (active) setAccess(state);
      } catch { if (active) setAccess("error"); }
    })();
    return () => { active = false; };
  }, [attempt]));

  if (!theme.ready) return <ThemePending/>;
  const accent = theme.strong, soft = theme.soft;

  return <Screen>
    <PatientSubscreenHeader title="Atividades terapêuticas" subtitle="Ferramentas e exercícios indicados para apoiar o processo terapêutico." accent={accent} onBack={() => router.back()}/>
    {id ? <PatientActivities patientId={id}/> : null}
    {access === "available" && id ? <Pressable accessibilityRole="button" onPress={() => setPicker(true)} style={({ pressed }) => [styles.action, { backgroundColor: accent }, pressed && styles.pressed]}>
      <Ionicons name="add" size={20} color={colors.textOnAction}/><Text style={styles.actionText}>Indicar atividade</Text>
    </Pressable> : null}
    {access === "not-included" ? <View style={styles.unavailable}>
      <View accessible accessibilityRole="button" accessibilityLabel="Indicar atividade, indisponível no seu plano" accessibilityState={{ disabled: true }} style={[styles.action, styles.actionDisabled]}>
        <Ionicons name="lock-closed-outline" size={18} color={colors.textMuted}/><Text style={[styles.actionText, { color: colors.textMuted }]}>Indicar atividade</Text>
      </View>
      <Text style={styles.notice}>{PLAN_NOTICES.assignActivity}</Text>
      <TextButton accentColor={accent} onPress={() => router.push(BILLING_ROUTE as never)}>Ver planos</TextButton>
    </View> : null}
    {access === "error" ? <View style={styles.unavailable}>
      <ErrorText message="Não foi possível verificar se a indicação de atividades está disponível. Verifique a conexão."/>
      <TextButton accentColor={accent} onPress={() => setAttempt(value => value + 1)}>Tentar novamente</TextButton>
    </View> : null}
    <ToolPickerSheet visible={picker} tools={tools} accent={accent} soft={soft} onClose={() => setPicker(false)} onSelect={tool => {
      setPicker(false);
      if (id) router.push({ pathname: "/patients/[id]/assign", params: { id, toolVersionId: tool.toolVersionId } });
    }}/>
  </Screen>;
}

const styles = StyleSheet.create({
  action: { minHeight: 50, borderRadius: radius.md, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs },
  actionText: { color: colors.textOnAction, fontSize: 15, fontWeight: "800" },
  actionDisabled: { backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.border },
  unavailable: { gap: spacing.xs },
  notice: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  pressed: { opacity: 0.78 },
});
