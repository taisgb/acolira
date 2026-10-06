import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TabBarIcon } from "@/components/navigation";
import { colors } from "@/theme/tokens";

export default function PatientTabs() {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 8);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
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
        tabBarItemStyle: {
          paddingTop: 1,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Hoje",
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon outline="home-outline" filled="home" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: "Histórico",
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon outline="time-outline" filled="time" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="session"
        options={{
          title: "Sessão",
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon outline="chatbubble-ellipses-outline" filled="chatbubble-ellipses" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="tools"
        options={{
          title: "Ferramentas",
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon outline="sparkles-outline" filled="sparkles" color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Perfil",
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon outline="person-outline" filled="person" color={color} focused={focused} />
          ),
        }}
      />
    </Tabs>
  );
}
