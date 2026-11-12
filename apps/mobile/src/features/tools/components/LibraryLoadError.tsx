import { memo } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import Svg, { Ellipse, G, Path, Rect } from "react-native-svg";
import type { SpacePalette } from "@/features/professional-space/model/professional-space";
import { colors } from "@/theme/tokens";

/** Ilustração local; não carrega imagens externas nem expõe dados terapêuticos. */
function LibraryIllustration({ palette }: { palette: SpacePalette }) {
  return (
    <Svg width={198} height={172} viewBox="0 0 198 172" accessible={false}>
      <Ellipse cx="98" cy="94" rx="94" ry="71" fill={palette.faint} />
      <Ellipse cx="97" cy="155" rx="75" ry="7" fill={palette.soft} />
      <G transform="translate(28 97)">
        <Path d="M16 19 L128 19 Q141 18 141 28 L141 44 Q138 54 125 54 L16 54 Q4 54 4 43 L4 29 Q4 20 16 19 Z" fill={palette.strong} opacity={0.57} />
        <Path d="M18 25 L123 25 Q132 25 132 36 Q132 47 122 47 L18 47 Q11 37 18 25 Z" fill="#FFFFFF" />
        <Path d="M15 24 Q9 35 15 48 M25 28 L124 28" stroke={palette.border} strokeWidth={2} strokeLinecap="round" fill="none" />
      </G>
      <G transform="translate(21 64)">
        <Path d="M19 20 L134 20 Q146 20 146 31 L146 47 Q144 57 131 57 L17 57 Q6 57 6 46 L6 32 Q6 20 19 20 Z" fill={palette.strong} opacity={0.39} />
        <Path d="M20 28 L129 28 Q137 28 137 39 Q137 50 127 50 L20 50 Q14 39 20 28 Z" fill="#FFFFFF" />
        <Path d="M20 28 Q14 38 20 50 M29 31 L127 31" stroke={palette.border} strokeWidth={2} strokeLinecap="round" fill="none" />
        <Path d="M0 20 L64 2 Q75 -1 87 4 L150 20 L92 35 Q79 38 65 34 Z" fill={palette.soft} stroke={palette.border} strokeWidth={1.5} />
      </G>
      <Path d="M102 70 Q103 49 102 18" stroke={palette.strong} strokeWidth={3} strokeLinecap="round" fill="none" opacity={0.83} />
      <Path d="M102 40 Q78 44 70 17 Q89 14 102 40 Z" fill={palette.strong} opacity={0.57} />
      <Path d="M101 30 Q106 4 133 5 Q132 29 101 30 Z" fill={palette.strong} opacity={0.73} />
      <Path d="M149 44 L154 37 M158 50 L166 46 M155 60 L164 61" stroke={palette.strong} strokeWidth={2.5} strokeLinecap="round" opacity={0.55} />
    </Svg>
  );
}

type LibraryLoadErrorProps = {
  palette: SpacePalette;
  onRetry(): void;
  retrying?: boolean;
};

/** Estado de erro único: falha de API nunca deve parecer catálogo vazio. */
export const LibraryLoadError = memo(function LibraryLoadError({ palette, onRetry, retrying = false }: LibraryLoadErrorProps) {
  return (
    <View style={[styles.card, { borderColor: palette.border, backgroundColor: colors.surface }]}>
      <LibraryIllustration palette={palette} />
      <Text style={styles.title} accessibilityRole="header" accessibilityLiveRegion="polite">
        Não foi possível carregar a biblioteca.
      </Text>
      <Text style={styles.subtitle}>Verifique sua conexão e tente novamente.</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Tentar carregar a biblioteca novamente"
        accessibilityState={{ disabled: retrying, busy: retrying }}
        disabled={retrying}
        onPress={onRetry}
        style={({ pressed }) => [styles.button, { backgroundColor: palette.strong }, pressed && { backgroundColor: palette.pressed }, retrying && styles.disabled]}
      >
        {retrying ? <ActivityIndicator size="small" color={colors.textOnAction} /> : <Ionicons name="refresh-outline" size={22} color={colors.textOnAction} />}
        <Text style={styles.buttonText}>{retrying ? "Carregando..." : "Tentar novamente"}</Text>
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 28,
    paddingHorizontal: 20,
    paddingVertical: 34,
    alignItems: "center",
    justifyContent: "center",
    gap: 13,
    marginTop: 6,
    minHeight: 340,
  },
  title: {
    fontSize: 18,
    lineHeight: 25,
    fontWeight: "800",
    letterSpacing: -0.35,
    color: colors.text,
    textAlign: "center",
    marginTop: 4,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 21,
    color: colors.textMuted,
    textAlign: "center",
  },
  button: {
    marginTop: 12,
    paddingHorizontal: 24,
    minHeight: 52,
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "stretch",
    gap: 10,
  },
  buttonText: { color: colors.textOnAction, fontSize: 15, fontWeight: "800" },
  disabled: { opacity: 0.65 },
});
