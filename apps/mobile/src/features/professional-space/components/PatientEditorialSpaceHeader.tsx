import { Image, Platform, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { ProfessionalSpaceMark } from "@/features/professional-space/components/ProfessionalSpaceBrand";
import { PremiumPatientHomeHeader } from "@/features/professional-space/components/PremiumPatientHomeHeader";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import { colors } from "@/theme/tokens";

const serif = Platform.select({ ios: "Georgia", android: "serif", web: "Georgia", default: "serif" });

/**
 * Cabeçalho editorial do Histórico Emocional, também utilizado em Ferramentas.
 * A marca da profissional é obtida do componente de logo autenticada existente;
 * não faz requisições diretas e não recebe identificadores de outros usuários.
 */
export function PatientEditorialSpaceHeader({ variant = "editorial" }: { variant?: "editorial" | "home" | "onboarding" }) {
  const { space, palette, status } = useProfessionalSpace();
  const { width } = useWindowDimensions();
  const isCompact = width < 375;

  if (status !== "ready" || !space) {
    return <View style={variant === "editorial" ? styles.identity : undefined}>
      {status === "empty" ? <Image source={require("../../../../assets/patient/home/acolira-logo.png")} resizeMode="contain" accessible accessibilityLabel="Acolira" style={styles.brand} /> :
        <View accessible accessibilityLabel={status === "loading" ? "Carregando identidade do espaço" : "Identidade do espaço indisponível"} accessibilityState={{ busy: status === "loading" }} style={styles.placeholder} />}
    </View>;
  }
  if (variant === "home") return <PremiumPatientHomeHeader />;
  return (
    <View style={[styles.identity, variant === "onboarding" && styles.onboardingIdentity]}>
      <View style={styles.identityLogo}>
        <ProfessionalSpaceMark size={61} />
      </View>
      <View style={styles.identityCopy}>
        <Text style={[styles.identityEyebrow, { color: palette.strong }]}>SEU ESPAÇO COM</Text>
        <Text numberOfLines={2} style={[styles.professionalName, isCompact && styles.professionalNameCompact]}>
          {space.professionalName}
        </Text>
        <Text numberOfLines={1} style={styles.spaceName}>
          {space.spaceName}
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
  onboardingIdentity: { paddingBottom: 0, borderBottomWidth: 0 },
  identityLogo: { flexShrink: 0 },
  brand: { width: 158, maxWidth: "100%", height: 52, alignSelf: "flex-start" },
  placeholder: { height: 61, width: 158 },
  identityCopy: { flex: 1, minWidth: 0, gap: 2 },
  identityEyebrow: { fontSize: 9.5, fontWeight: "800", letterSpacing: 1.7 },
  professionalName: { fontFamily: serif, fontSize: 21, fontWeight: "700", lineHeight: 24, color: colors.text },
  professionalNameCompact: { fontSize: 18, lineHeight: 22 },
  spaceName: { fontSize: 11.5, lineHeight: 16, color: colors.textMuted },
  poweredBy: { width: 47, alignItems: "flex-end", gap: 1, alignSelf: "center" },
  poweredHint: { color: colors.textSubtle, fontSize: 10 },
  poweredName: { fontSize: 11.5, fontWeight: "800", letterSpacing: -0.3 },
});
