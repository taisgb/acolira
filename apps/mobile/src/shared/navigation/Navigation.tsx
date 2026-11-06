import type { ComponentProps } from "react";
import { StyleSheet, View, type ColorValue } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors } from "@/theme/tokens";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

export function TabBarIcon({
  outline,
  filled,
  color,
  focused,
  activeBackground,
}: {
  outline: IoniconName;
  filled: IoniconName;
  color: ColorValue;
  focused: boolean;
  activeBackground?: ColorValue;
}) {
  return (
    <View style={[styles.shell, focused && styles.shellActive, focused && activeBackground ? { backgroundColor: activeBackground } : null]}>
      <Ionicons name={focused ? filled : outline} size={21} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    width: 40,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  shellActive: {
    backgroundColor: colors.primaryFaint,
  },
});
