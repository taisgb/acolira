import { Tabs } from "expo-router";
import { colors } from "@/theme/tokens";

export default function PsychologistTabs() {
  return <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.textMuted, tabBarStyle: { borderTopColor: colors.border, backgroundColor: colors.surface } }}>
    <Tabs.Screen name="index" options={{ title: "Visão geral" }} />
    <Tabs.Screen name="patients" options={{ title: "Pacientes" }} />
    <Tabs.Screen name="invitations" options={{ title: "Convites" }} />
    <Tabs.Screen name="profile" options={{ title: "Conta" }} />
  </Tabs>;
}
