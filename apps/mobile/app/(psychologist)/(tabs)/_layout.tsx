import { Tabs } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useProfessionalVisualTheme } from "@/features/professional-space/model/use-professional-visual-theme";
import { hapticSelection } from "@/lib/haptics";
import { colors } from "@/theme/tokens";
import type { ComponentProps } from "react";

type TabIcon = ComponentProps<typeof Ionicons>["name"];

/** Four standard destinations; personalization is visible only with verified plan permission. */
const destinations: {
  route: string;
  label: string;
  icon: TabIcon;
  activeIcon: TabIcon;
  premium?: boolean;
}[] = [
  { route: "index", label: "Hoje", icon: "home-outline", activeIcon: "home" },
  { route: "patients", label: "Pacientes", icon: "people-outline", activeIcon: "people" },
  { route: "tools", label: "Biblioteca", icon: "book-outline", activeIcon: "book" },
  { route: "personalization", label: "Personalizar", icon: "color-palette-outline", activeIcon: "color-palette", premium: true },
  { route: "profile", label: "Configurações", icon: "settings-outline", activeIcon: "settings" },
];

type TabsBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

function ProfessionalTabBar({ state, navigation }: TabsBarProps) {
  const insets = useSafeAreaInsets();
  const theme = useProfessionalVisualTheme(state.routes[state.index]?.key);
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 360 || fontScale >= 1.25;

  if (!theme.ready) return <View style={[styles.bar, { minHeight: 75 + Math.max(insets.bottom, 8) }]} />;

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, {
        paddingBottom: Math.max(insets.bottom, 8),
        paddingHorizontal: compact ? 7 : 11,
      }]}
    >
      {destinations.filter(destination => !destination.premium || theme.canPersonalize).map(destination => {
        const route = state.routes.find(item => item.name === destination.route);
        if (!route) return null;
        const routeFocused = state.index === state.routes.indexOf(route);
        const focused = routeFocused || (destination.route === "patients" && state.routes[state.index]?.name === "invitations") || (destination.route === "tools" && state.routes[state.index]?.name === "library");
        return (
          <Pressable
            key={destination.route}
            accessibilityRole="tab"
            accessibilityLabel={destination.label}
            accessibilityState={{ selected: focused }}
            onPress={() => {
              const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
              if (!routeFocused && !event.defaultPrevented) {
                void hapticSelection();
                navigation.navigate(route.name, route.params);
              }
            }}
            onLongPress={() => navigation.emit({ type: "tabLongPress", target: route.key })}
            style={({ pressed }) => [styles.tab, focused && [styles.activeTab, { backgroundColor: theme.soft }], pressed && styles.pressed]}
          >
            <Ionicons name={focused ? destination.activeIcon : destination.icon} color={focused ? theme.strong : colors.textMuted} size={compact ? 21 : 23} />
            <Text
              numberOfLines={compact ? 2 : 1}
              adjustsFontSizeToFit={false}
              style={[styles.label, compact && styles.labelCompact, focused && [styles.activeLabel, { color: theme.strong }]]}
            >{destination.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function PsychologistTabs() {
  return (
    <Tabs
      tabBar={props => <ProfessionalTabBar {...props} />}
      screenOptions={{ headerShown: false, tabBarHideOnKeyboard: true }}
    >
      <Tabs.Screen name="index" options={{ title: "Hoje" }} />
      <Tabs.Screen name="patients" options={{ title: "Pacientes" }} />
      <Tabs.Screen name="tools" options={{ title: "Biblioteca" }} />
      <Tabs.Screen name="personalization" options={{ title: "Personalizar espaço", href: null }} />
      <Tabs.Screen name="profile" options={{ title: "Configurações" }} />
      <Tabs.Screen name="follow-up" options={{ href: null }} />
      <Tabs.Screen name="session" options={{ href: null }} />
      <Tabs.Screen name="invitations" options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 3,
    paddingTop: 9,
    backgroundColor: "#FFFCF8",
    borderTopWidth: 1,
    borderTopColor: "#E9ECE5",
    borderTopLeftRadius: 25,
    borderTopRightRadius: 25,
    shadowColor: "#1E3C2C",
    shadowOpacity: 0.065,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -3 },
    elevation: 9,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 57,
    borderRadius: 17,
    paddingTop: 8,
    paddingBottom: 7,
    paddingHorizontal: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  activeTab: { backgroundColor: "#E6F0E7" },
  label: {
    color: colors.textMuted,
    fontSize: 10.5,
    lineHeight: 14,
    fontWeight: "600",
    textAlign: "center",
    includeFontPadding: false,
  },
  labelCompact: { fontSize: 10, lineHeight: 12 },
  activeLabel: { color: "#17563F", fontWeight: "800" },
  pressed: { opacity: 0.73 },
});
