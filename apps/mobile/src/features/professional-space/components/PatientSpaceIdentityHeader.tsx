import Ionicons from "@expo/vector-icons/Ionicons";
import { Platform, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { ProfessionalSpaceMark } from "@/features/professional-space/components/ProfessionalSpaceBrand";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import { colors } from "@/theme/tokens";

/**
 * Mesmo cabeçalho editorial usado no Histórico Emocional do paciente.
 * Mantém o fallback do Acolira e respeita a paleta do Espaço Profissional.
 * Não consulta registros clínicos, apenas dados já disponíveis no provider.
 */
export function PatientSpaceIdentityHeader() {
  const { palette, space } = useProfessionalSpace();
  const { width } = useWindowDimensions();
  const isCompact = width < 375;

  return (
    <View style={styles.identity}>
      <View style={styles.identityLogo}>
        {space ? (
          <ProfessionalSpaceMark size={61} />
        ) : (
          <View style={[styles.identityFallback, { backgroundColor: palette.soft }]}>
            <Ionicons name="leaf-outline" size={30} color={palette.strong} />
          </View>
        )}
      </View>
      <View style={styles.identityCopy}>
        <Text style={[styles.identityEyebrow, { color: palette.strong }]}>SEU ESPAÇO COM</Text>
        <Text numberOfLines={2} style={[styles.professionalName, isCompact && styles.professionalNameCompact]}>
          {space?.professionalName || "Acolira"}
        </Text>
        <Text numberOfLines={1} style={styles.spaceName}>
          {space?.spaceName ?? "Seu acompanhamento emocional"}
        </Text>
      </View>
      <View style={styles.poweredBy}>
        <Text style={styles.poweredHint}>por</Text>
        <Text style={[styles.poweredName, { color: palette.strong }]}>acolira</Text>
      </View>
    </View>
  );
}

const serif = Platform.select({ ios: "Georgia", android: "serif", web: "Georgia", default: "serif" });
const styles = StyleSheet.create({
  identity: { flexDirection: "row", alignItems: "center", gap: 12, paddingBottom: 17, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  identityLogo: { flexShrink: 0 },
  identityFallback: { width: 61, height: 61, borderRadius: 31, alignItems: "center", justifyContent: "center" },
  identityCopy: { flex: 1, minWidth: 0, gap: 2 },
  identityEyebrow: { fontSize: 9.5, fontWeight: "800", letterSpacing: 1.7 },
  professionalName: { fontFamily: serif, fontSize: 21, fontWeight: "700", lineHeight: 24, color: colors.text },
  professionalNameCompact: { fontSize: 18, lineHeight: 22 },
  spaceName: { fontSize: 11.5, lineHeight: 16, color: colors.textMuted },
  poweredBy: { width: 47, alignItems: "flex-end", gap: 1, alignSelf: "center" },
  poweredHint: { color: colors.textSubtle, fontSize: 10 },
  poweredName: { fontSize: 11.5, fontWeight: "800", letterSpacing: -0.3 },
});
