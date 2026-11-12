import { useWindowDimensions, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { ProfessionalSpaceMark } from "@/features/professional-space/components/ProfessionalSpaceBrand";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import { colors } from "@/theme/tokens";

/**
 * Cabeçalho exclusivo da Home com Espaço Profissional autorizado.
 * A própria API retorna `space` apenas para vínculo ativo e recurso
 * PROFESSIONAL_SPACE habilitado. Sem essa autorização, o componente
 * chamador preserva integralmente o cabeçalho institucional existente.
 *
 * A paleta é derivada de accentTheme / accentHex (quando autorizado
 * pelo backend); nunca fixar cores de planos ou usar hostname como permissão.
 */
export function PremiumPatientHomeHeader() {
  const { space, palette } = useProfessionalSpace();
  const { width } = useWindowDimensions();
  const compact = width < 375;

  if (!space) return null;

  const welcome =
    space.welcomeMessage?.trim() ||
    "Este é um espaço para acompanhar como você tem se sentido entre nossas sessões.";

  return (
    <View
      accessible={false}
      style={[
        styles.card,
        compact && styles.cardCompact,
        { borderColor: palette.border, backgroundColor: palette.faint },
      ]}
    >
      <View pointerEvents="none" accessible={false} style={styles.waves}>
        <Svg width="100%" height="100%" viewBox="0 0 350 88" preserveAspectRatio="none">
          <Path d="M112 88C170 46 212 73 260 46 295 27 326 40 350 12V88Z" fill={palette.soft} opacity={0.72} />
          <Path d="M175 88C220 68 265 87 309 52 330 37 341 43 350 32V88Z" fill={palette.border} opacity={0.42} />
        </Svg>
      </View>

      <View style={styles.identity}>
        <ProfessionalSpaceMark size={compact ? 54 : 62} />
        <View style={[styles.divider, { backgroundColor: palette.border }]} />
        <View style={styles.identityCopy}>
          <Text style={[styles.eyebrow, { color: palette.strong }]}>
            SEU ESPAÇO DE ACOMPANHAMENTO
          </Text>
          <Text style={[styles.professionalName, compact && styles.professionalNameCompact]}>
            {space.professionalName}
          </Text>
          <Text style={styles.spaceName}>
            {space.spaceName}
          </Text>
        </View>
      </View>

      <Text style={styles.welcome}>{welcome}</Text>
      <View
        accessible={false}
        style={[styles.accentLine, { backgroundColor: palette.strong }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: "relative",
    overflow: "hidden",
    borderWidth: 1,
    borderRadius: 24,
    paddingHorizontal: 17,
    paddingTop: 20,
    paddingBottom: 17,
    gap: 0,
    shadowColor: "#1B2A26",
    shadowOpacity: 0.045,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 1,
  },
  cardCompact: { paddingHorizontal: 14, paddingTop: 17, paddingBottom: 15 },
  waves: { position: "absolute", bottom: 0, right: 0, width: "100%", height: 88 },
  identity: { flexDirection: "row", alignItems: "center", gap: 11 },
  divider: { width: 1, height: 55, flexShrink: 0 },
  identityCopy: { flex: 1, minWidth: 0, gap: 2 },
  eyebrow: {
    fontSize: 9,
    lineHeight: 12.5,
    fontWeight: "800",
    letterSpacing: 0.95,
  },
  professionalName: {
    color: colors.text,
    fontSize: 20,
    lineHeight: 25,
    fontWeight: "800",
    letterSpacing: -0.45,
  },
  professionalNameCompact: { fontSize: 18, lineHeight: 23 },
  spaceName: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  welcome: {
    marginTop: 17,
    marginBottom: 14,
    color: colors.textMuted,
    fontSize: 13.5,
    lineHeight: 20,
  },
  accentLine: { width: 49, height: 3, borderRadius: 999 },
});
