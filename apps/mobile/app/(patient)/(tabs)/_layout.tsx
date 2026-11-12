import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ColorValue } from "react-native";
import type { ComponentProps } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { TabBarIcon } from "@/shared/navigation/Navigation";
import { colors } from "@/theme/tokens";
import { hapticSelection } from "@/lib/haptics";
import { useProfessionalSpace } from "@/providers/professional-space-provider";

export default function PatientTabs() {
  const insets = useSafeAreaInsets();
  const { palette } = useProfessionalSpace();
  const bottom = Math.max(insets.bottom, 8);
  const icon = (outline: ComponentProps<typeof Ionicons>["name"], filled: ComponentProps<typeof Ionicons>["name"]) =>
    ({ color, focused }: { color: ColorValue; focused: boolean; size: number }) => (
      <TabBarIcon outline={outline} filled={filled} color={color} focused={focused} activeBackground={palette.soft} />
    );

  return (
    <Tabs
      screenListeners={{ tabPress: () => hapticSelection() }}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: palette.strong,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          height: 58 + bottom,
          paddingTop: 6,
          paddingBottom: bottom,
          borderTopColor: colors.border,
          backgroundColor: colors.surface,
        },
        tabBarLabelStyle: {
          fontSize: 10,
          lineHeight: 13,
          fontWeight: "600",
          marginTop: 1,
        },
        tabBarItemStyle: { paddingTop: 1 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Início", tabBarIcon: icon("home-outline", "home") }} />
      <Tabs.Screen name="history" options={{ title: "Histórico", tabBarIcon: icon("time-outline", "time") }} />
      <Tabs.Screen name="session" options={{ title: "Sessão", tabBarIcon: icon("chatbubble-ellipses-outline", "chatbubble-ellipses") }} />
      <Tabs.Screen name="tools" options={{ title: "Ferramentas", tabBarIcon: icon("sparkles-outline", "sparkles") }} />
      <Tabs.Screen name="profile" options={{ title: "Perfil", tabBarIcon: icon("person-outline", "person") }} />
    </Tabs>
  );
}
