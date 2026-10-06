import { Tabs } from "expo-router";
import { StyleSheet, Text, type ColorValue } from "react-native";
import { colors } from "@/theme/tokens";

function TabIcon({ glyph, color, focused }: { glyph: string; color: ColorValue; focused: boolean }) {
  return <Text style={[styles.icon, { color }, focused && styles.iconActive]}>{glyph}</Text>;
}

export default function PatientTabs() {
  return <Tabs screenOptions={{
    headerShown: false,
    tabBarActiveTintColor: colors.primary,
    tabBarInactiveTintColor: colors.textMuted,
    tabBarStyle: styles.tabBar,
    tabBarLabelStyle: styles.label,
    tabBarItemStyle: styles.item,
  }}>
    <Tabs.Screen name="index" options={{ title: "Hoje", tabBarIcon: ({ color, focused }) => <TabIcon glyph="⌂" color={color} focused={focused} /> }} />
    <Tabs.Screen name="history" options={{ title: "Histórico", tabBarIcon: ({ color, focused }) => <TabIcon glyph="◷" color={color} focused={focused} /> }} />
    <Tabs.Screen name="session" options={{ title: "Sessão", tabBarIcon: ({ color, focused }) => <TabIcon glyph="◇" color={color} focused={focused} /> }} />
    <Tabs.Screen name="tools" options={{ title: "Ferramentas", tabBarIcon: ({ color, focused }) => <TabIcon glyph="✦" color={color} focused={focused} /> }} />
    <Tabs.Screen name="profile" options={{ title: "Perfil", tabBarIcon: ({ color, focused }) => <TabIcon glyph="○" color={color} focused={focused} /> }} />
  </Tabs>;
}

const styles = StyleSheet.create({
  tabBar: { height: 68, paddingTop: 7, paddingBottom: 8, borderTopColor: colors.border, backgroundColor: colors.surface },
  item: { gap: 1 },
  label: { fontSize: 10, fontWeight: "600" },
  icon: { fontSize: 21, lineHeight: 23, fontWeight: "500" },
  iconActive: { fontWeight: "800" },
});
