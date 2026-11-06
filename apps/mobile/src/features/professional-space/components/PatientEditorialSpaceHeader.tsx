import Ionicons from "@expo/vector-icons/Ionicons";
import { Platform, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { ProfessionalSpaceMark } from "@/features/professional-space/components/ProfessionalSpaceBrand";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import { colors } from "@/theme/tokens";

const serif = Platform.select({ ios: "Georgia", android: "serif", web: "Georgia", default: "serif" });

/**
 * Cabeçalho editorial do Histórico Emocional, também utilizado em Ferramentas.
 * A marca da profissional é obtida do componente de logo autenticada existente;
 * não faz requisições diretas e não recebe identificadores de outros usuários.
 */
export function PatientEditorialSpaceHeader() {
  const { space, palette } = useProfessionalSpace();
  const { width } = useWindowDimensions();
  const isCompact = width < 375;

  return (
    <View style={styles.identity}>
      <View style={styles.identityLogo}>
        {space ? <ProfessionalSpaceMark size={61} /> : (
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
      <View style={styles.poweredBy} accessibilityLabel="por Acolira">
        <Text style={styles.poweredHint}>por</Text>
        <Text style={[styles.poweredName, { color: palette.strong }]}>acolira</Text>
      </View>
    </View>
  );
}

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
