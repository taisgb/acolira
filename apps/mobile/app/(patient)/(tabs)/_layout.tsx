import { Tabs } from "expo-router";
import { colors } from "@/theme/tokens";

export default function PatientTabs() {
  return <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.textMuted, tabBarStyle: { borderTopColor: colors.border, backgroundColor: colors.surface }, tabBarLabelStyle: { fontSize: 11, fontWeight: "600" } }}>
    <Tabs.Screen name="index" options={{ title: "Hoje" }} />
    <Tabs.Screen name="history" options={{ title: "Histórico" }} />
    <Tabs.Screen name="session" options={{ title: "Sessão" }} />
    <Tabs.Screen name="tools" options={{ title: "Ferramentas" }} />
    <Tabs.Screen name="profile" options={{ title: "Perfil" }} />
  </Tabs>;
}
