import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { CareGoals } from "@/features/goals/components/CareGoals";
import { Screen, Subtitle, Title } from "@/shared/ui";
import { colors, spacing } from "@/theme/tokens";

export default function ProfessionalPatientGoalsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  return <Screen>
    <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}>
      <Ionicons name="chevron-back" size={18} color={colors.primary} />
      <Text style={styles.backText}>Voltar ao acompanhamento</Text>
    </Pressable>
    <Title>Metas</Title>
    <Subtitle>Crie e acompanhe metas deste paciente, respeitando as permissões do vínculo.</Subtitle>
    {id ? <CareGoals patientId={id} /> : null}
  </Screen>;
}
const styles = StyleSheet.create({
  back: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 3, minHeight: 44 },
  backText: { color: colors.primary, fontWeight: "700", fontSize: 13 },
});
