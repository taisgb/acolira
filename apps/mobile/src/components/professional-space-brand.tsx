import { Image, StyleSheet, Text, View } from "react-native";
import { colors, radius, spacing } from "@/theme/tokens";
import { authenticatedAssetSource } from "@/lib/api";
import { useProfessionalSpace } from "@/providers/professional-space-provider";

function initials(value: string) {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  if (!first) return "AC";
  if (parts.length === 1) return first.slice(0, 2).toUpperCase();
  const last = parts.at(-1) ?? first;
  return `${first[0] ?? ""}${last[0] ?? ""}`.toUpperCase();
}

export function ProfessionalSpaceMark({ size = 44 }: { size?: number }) {
  const { space, palette } = useProfessionalSpace();
  const logoSource = space?.logoAvailable ? authenticatedAssetSource("/patient/professional-space/logo") : null;
  if (!space) return null;
  return (
    <View style={[styles.mark, { width: size, height: size, borderRadius: size / 2, borderColor: palette.border, backgroundColor: palette.faint }]}> 
      {logoSource ? (
        <Image source={logoSource} resizeMode="contain" style={{ width: "100%", height: "100%", borderRadius: size / 2 }} accessibilityLabel={`Identidade visual de ${space.spaceName}`} />
      ) : (
        <Text style={[styles.initials, { color: palette.strong, fontSize: Math.max(11, Math.round(size * 0.29)) }]}>{initials(space.spaceName)}</Text>
      )}
    </View>
  );
}

export function PatientSpaceBar() {
  const { space, palette } = useProfessionalSpace();
  if (!space) return null;
  return (
    <View style={[styles.bar, { borderColor: palette.border, backgroundColor: palette.faint }]}> 
      <ProfessionalSpaceMark size={36} />
      <View style={styles.barCopy}>
        <Text numberOfLines={1} style={styles.barName}>{space.spaceName}</Text>
        <Text numberOfLines={1} style={styles.barMeta}>Acompanhamento com {space.professionalName}</Text>
      </View>
      <Text style={[styles.powered, { color: palette.strong }]}>acolira</Text>
    </View>
  );
}

export function PatientSpaceHero() {
  const { space, palette } = useProfessionalSpace();
  if (!space) return null;
  return (
    <View style={[styles.hero, { borderColor: palette.border, backgroundColor: palette.faint }]}> 
      <View style={styles.heroTop}>
        <ProfessionalSpaceMark size={58} />
        <View style={styles.heroIdentity}>
          <Text style={[styles.eyebrow, { color: palette.strong }]}>SEU ESPAÇO DE ACOMPANHAMENTO</Text>
          <Text style={styles.heroName}>{space.professionalName}</Text>
          <Text style={styles.professional}>{space.spaceName}</Text>
        </View>
      </View>
      <Text style={styles.welcome}>{space.welcomeMessage || "Um espaço para acompanhar seu cuidado e perceber o que acontece entre as sessões."}</Text>
      <View style={[styles.accentLine, { backgroundColor: palette.strong }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { overflow: "hidden", borderWidth: 2, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  initials: { fontWeight: "800", letterSpacing: 0.3 },
  bar: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderRadius: radius.md },
  barCopy: { flex: 1, minWidth: 0 },
  barName: { color: colors.text, fontSize: 13, lineHeight: 17, fontWeight: "800" },
  barMeta: { color: colors.textMuted, fontSize: 10, lineHeight: 14, marginTop: 1 },
  powered: { fontSize: 11, lineHeight: 14, fontWeight: "800", letterSpacing: -0.3 },
  hero: { gap: spacing.md, padding: spacing.md, borderWidth: 1, borderRadius: radius.lg, overflow: "hidden" },
  heroTop: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  heroIdentity: { flex: 1, minWidth: 0, gap: 2 },
  eyebrow: { fontSize: 9, lineHeight: 13, fontWeight: "900", letterSpacing: 0.9 },
  heroName: { color: colors.text, fontSize: 20, lineHeight: 25, fontWeight: "800", letterSpacing: -0.45 },
  professional: { color: colors.textMuted, fontSize: 12, lineHeight: 17, fontWeight: "600" },
  welcome: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  accentLine: { width: 44, height: 3, borderRadius: radius.pill },
});
