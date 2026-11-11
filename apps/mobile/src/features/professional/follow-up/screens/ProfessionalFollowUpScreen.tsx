import { Screen, Subtitle, Title } from "@/shared/ui";
import { colors, radius, spacing } from "@/theme/tokens";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View, type ColorValue } from "react-native";
import type { ComponentProps } from "react";

type Icon = ComponentProps<typeof Ionicons>["name"];
const resources: { title: string; description: string; icon: Icon; route: string; bg: ColorValue }[] = [
  { title: "Evolução emocional", description: "Consulte registros, frequência e indicadores de cada paciente.", icon: "stats-chart-outline", route: "/(psychologist)/(tabs)/patients?action=analytics", bg: "#E5F2E9" },
  { title: "Metas", description: "Acompanhe check-ins e crie metas para seus pacientes.", icon: "locate-outline", route: "/(psychologist)/(tabs)/patients?action=goal", bg: "#F2EAF9" },
  { title: "Atividades", description: "Veja ferramentas atribuídas e acompanhe seu andamento.", icon: "checkbox-outline", route: "/(psychologist)/(tabs)/patients?action=tool", bg: "#E8EFF8" },
  { title: "Notas para a sessão", description: "Acesse as notas que os pacientes compartilharam para conversar na próxima sessão.", icon: "document-text-outline", route: "/(psychologist)/(tabs)/session", bg: "#F8EEE5" },
];
export default function ProfessionalFollowUpScreen() {
  const router = useRouter();
  return <Screen>
    <View style={styles.head}><Text style={styles.eyebrow}>ACOMPANHAMENTO PROFISSIONAL</Text><Title>Acompanhar</Title><Subtitle>Registros e recursos organizados para apoiar o cuidado entre sessões.</Subtitle></View>
    {resources.map(item => <Pressable key={item.title} accessibilityRole="button" onPress={() => router.push(item.route as never)} style={({ pressed }) => [styles.card, pressed && { opacity: 0.78 }]}>
      <View style={[styles.icon, { backgroundColor: item.bg }]}><Ionicons name={item.icon} size={24} color={colors.primary}/></View>
      <View style={styles.copy}><Text style={styles.title}>{item.title}</Text><Text style={styles.description}>{item.description}</Text></View>
      <Ionicons name="chevron-forward" size={19} color={colors.textMuted}/>
    </Pressable>)}
  </Screen>;
}
const styles = StyleSheet.create({
  head: { gap: 8 }, eyebrow: { color: colors.primary, fontWeight: "800", letterSpacing: 1.5, fontSize: 10 },
  card: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.md, gap: spacing.md, minHeight: 107 },
  icon: { width: 50, height: 50, borderRadius: 16, justifyContent: "center", alignItems: "center" },
  copy: { flex: 1, gap: 5 }, title: { color: colors.text, fontSize: 15, fontWeight: "800" }, description: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
});
