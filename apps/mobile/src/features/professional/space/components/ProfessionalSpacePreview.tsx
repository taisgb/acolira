import { OfficialAcoliraLogo } from "@/shared/ui/OfficialAcoliraLogo";
import { Image, type ImageSourcePropType, StyleSheet, Text, View } from "react-native";
import { defaultSpacePalette, paletteForTheme } from "@/features/professional-space/model/professional-space";
import type { AccentTheme } from "@/lib/types";
import { colors, radius, spacing } from "@/theme/tokens";

type Props = {
  spaceName?: string | null;
  welcomeMessage?: string | null;
  guidance?: string | null;
  accentTheme?: AccentTheme | null;
  accentHex?: string | null;
  customColorEnabled?: boolean;
  logoSource?: ImageSourcePropType | null;
  personalized: boolean;
  showGuidance?: boolean;
};

/** Prévia ilustrativa: não consulta nem expõe dados clínicos ou de pacientes. */
export function ProfessionalSpacePreview({
  spaceName,
  welcomeMessage,
  guidance,
  accentTheme,
  accentHex,
  customColorEnabled = false,
  logoSource,
  personalized,
  showGuidance = true,
}: Props) {
  const palette = personalized
    ? paletteForTheme(accentTheme, customColorEnabled ? accentHex : null)
    : defaultSpacePalette;
  const label = personalized && spaceName?.trim() ? spaceName.trim() : "Acolira";
  const message = personalized && welcomeMessage?.trim()
    ? welcomeMessage.trim()
    : "Um espaço para acompanhar como você se sente entre as sessões.";
  const initials = label.slice(0, 2).toLocaleUpperCase("pt-BR");

  return (
    <View style={styles.phone} accessibilityLabel="Prévia ilustrativa da tela inicial do paciente">
      <View style={styles.brandRow}>
        <OfficialAcoliraLogo width={110} />
        <Text style={styles.today}>INÍCIO</Text>
      </View>
      <View style={[styles.hero, { backgroundColor: palette.faint, borderColor: palette.border }]}>
        <View style={styles.identity}>
          <View style={[styles.mark, { borderColor: palette.border }]}>
            {personalized && logoSource ? (
              <Image source={logoSource} style={styles.markImage} resizeMode="cover" />
            ) : <Text style={[styles.markText, { color: palette.strong }]}>{initials}</Text>}
          </View>
          <View style={styles.identityCopy}>
            <Text style={[styles.kicker, { color: palette.strong }]}>
              {personalized ? "SEU ESPAÇO DE ACOMPANHAMENTO" : "ACOMPANHAMENTO EMOCIONAL"}
            </Text>
            <Text style={styles.name} numberOfLines={2}>{label}</Text>
          </View>
        </View>
        <Text style={styles.message}>{message}</Text>
      </View>
      {personalized && showGuidance && guidance?.trim() ? (
        <View style={[styles.guidance, { borderColor: palette.border }]}>
          <Text style={[styles.kicker, { color: palette.strong }]}>ORIENTAÇÃO PARA VOCÊ</Text>
          <Text numberOfLines={3} style={styles.message}>{guidance.trim()}</Text>
        </View>
      ) : null}
      <View style={[styles.checkin, { backgroundColor: palette.strong }]}>
        <Text style={styles.checkinKicker}>CHECK-IN EMOCIONAL</Text>
        <Text style={styles.checkinTitle}>Como você está agora?</Text>
      </View>
      <Text style={styles.footnote}>Prévia ilustrativa. A aparência final depende do vínculo e das configurações salvas.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  phone: { padding: spacing.md, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, gap: spacing.sm },
  brandRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  today: { fontSize: 9, fontWeight: "800", letterSpacing: 1.1, color: colors.textMuted },
  hero: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  identity: { flexDirection: "row", gap: spacing.sm, alignItems: "center" },
  mark: { width: 50, height: 50, borderRadius: 25, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", overflow: "hidden", borderWidth: 1.5 },
  markImage: { width: "100%", height: "100%" },
  markText: { fontSize: 16, fontWeight: "800" },
  identityCopy: { flex: 1, gap: 4 },
  kicker: { fontSize: 9, fontWeight: "800", letterSpacing: 0.5 },
  name: { fontSize: 17, lineHeight: 22, fontWeight: "800", color: colors.text },
  message: { fontSize: 13, lineHeight: 19, color: colors.textMuted },
  guidance: { borderWidth: 1, borderRadius: radius.sm, padding: spacing.sm, gap: 6 },
  checkin: { minHeight: 80, justifyContent: "center", borderRadius: radius.md, paddingHorizontal: spacing.md, gap: 5 },
  checkinKicker: { color: "#E7F0EB", fontSize: 9, letterSpacing: 0.9, fontWeight: "800" },
  checkinTitle: { color: "#FFFFFF", fontSize: 19, fontWeight: "800" },
  footnote: { color: colors.textSubtle, fontSize: 10, lineHeight: 15 },
});
