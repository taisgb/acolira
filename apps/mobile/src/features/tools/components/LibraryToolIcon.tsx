import type { ComponentProps } from "react";
import Feather from "@expo/vector-icons/Feather";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { View, StyleSheet } from "react-native";

type FeatherName = ComponentProps<typeof Feather>["name"];

/** The published tool code is a presentation key; access/definition remains server-owned.
 * These are mobile equivalents of the Lucide icons in web/library-presentation.tsx.
 */
const GLYPHS: Record<string, FeatherName> = {
  "SG-001": "wind", "SG-002": "eye", "SG-003": "crosshair", "SG-004": "maximize",
  "SG-005": "pause-circle", "TCC-003": "check-square", "ACT-001": "cloud",
  "ACT-002": "compass", "ACT-003": "navigation", "DBT-001": "shield",
  "DBT-002": "repeat", "DBT-003": "message-square", "GES-001": "eye",
  "GES-002": "user", "GES-003": "columns", "TE-001": "layers",
  "TE-002": "heart", "TE-003": "bookmark",
};

export function LibraryToolIcon({ code, color, background, size = 48 }: {
  code?: string;
  color: string;
  background: string;
  size?: number;
}) {
  return (
    <View style={[styles.icon, { backgroundColor: background, width: size, height: size, borderRadius: Math.round(size / 3) }]}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {code === "TCC-001" ? (
        <MaterialCommunityIcons name="brain" size={Math.round(size * 0.47)} color={color} />
      ) : code === "TCC-002" ? (
        <MaterialCommunityIcons name="shoe-print" size={Math.round(size * 0.47)} color={color} />
      ) : (
        <Feather name={GLYPHS[code || ""] || "book-open"} size={Math.round(size * 0.47)} color={color} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ icon: { alignItems: "center", justifyContent: "center", flexShrink: 0 } });
