import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { CareGoals } from "@/features/goals/components/CareGoals";
import { useProfessionalVisualTheme } from "@/features/professional-space/model/use-professional-visual-theme";
import { ThemePending } from "@/features/professional/patients/components/PatientSubscreen";
import { Screen, Subtitle, Title } from "@/shared/ui";
import { spacing } from "@/theme/tokens";

export default function ProfessionalPatientGoalsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useProfessionalVisualTheme();
  // Sem tema confirmado não há cor a exibir (evita flash institucional em espaços personalizados).
  if (!theme.ready) return <ThemePending />;
  return <Screen>
    <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}>
      <Ionicons name="chevron-back" size={18} color={theme.strong} />
      <Text style={[styles.backText, { color: theme.strong }]}>Voltar ao acompanhamento</Text>
    </Pressable>
    <Title>Metas</Title>
    <Subtitle>Crie e acompanhe metas deste paciente, respeitando as permissões do vínculo.</Subtitle>
    {id ? <CareGoals patientId={id} accent={{ strong: theme.strong, soft: theme.soft, pressed: theme.pressed, faint: theme.faint, border: theme.border }} /> : null}
  </Screen>;
}
const styles = StyleSheet.create({
  back: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 3, minHeight: 44 },
  backText: { fontWeight: "700", fontSize: 13 },
});
