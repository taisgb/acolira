import type { ReactNode } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text, View } from "react-native";
import { Screen } from "@/components/ui";
import type { SpacePalette } from "@/features/professional-space/model/professional-space";
import { colors } from "@/theme/tokens";

type ProfileUser = {
  displayName?: string | null;
  email?: string | null;
  emailVerified?: boolean | null;
} | null | undefined;

type PatientProfileLayoutProps = {
  header: ReactNode;
  user: ProfileUser;
  palette: SpacePalette;
  accompaniment: ReactNode;
  orientations: ReactNode;
  preferences: ReactNode;
  support: ReactNode;
  security: ReactNode;
  overlay?: ReactNode;
};

function ProfileSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.sectionHeading}>{title}</Text>
      <View style={styles.sectionContents}>{children}</View>
    </View>
  );
}

function ProfileIdentity({ user, palette }: { user: ProfileUser; palette: SpacePalette }) {
  const name = user?.displayName?.trim() || "Paciente";
  const initial = Array.from(name)[0]?.toLocaleUpperCase("pt-BR") || "P";
  const verified = user?.emailVerified === true;

  return (
    <View style={styles.identity} accessible accessibilityLabel={`Conta de ${name}. ${verified ? "E-mail verificado" : "E-mail não verificado"}.`}>
      <View style={[styles.avatar, { backgroundColor: palette.soft }]} importantForAccessibility="no">
        <Text style={[styles.avatarLetter, { color: palette.strong }]}>{initial}</Text>
      </View>
      <View style={styles.identityCopy}>
        <Text numberOfLines={2} style={styles.accountName}>{name}</Text>
        {user?.email ? <Text numberOfLines={2} selectable style={styles.email}>{user.email}</Text> : null}
        <View style={styles.verificationRow}>
          <Ionicons
            name={verified ? "checkmark-circle" : "information-circle-outline"}
            size={15}
            color={verified ? colors.positive : colors.warning}
            importantForAccessibility="no"
          />
          <Text style={[styles.verification, !verified && styles.unverified]}>
            {verified ? "E-mail verificado" : "E-mail ainda não verificado"}
          </Text>
        </View>
      </View>
    </View>
  );
}

/**
 * Composição do Perfil: conta, vínculo, cuidados e segurança.
 * Recebe o cabeçalho institucional ou profissional já autorizado pelo provider.
 * Não cria links fictícios de edição, não consulta planos nem dados clínicos.
 */
export function PatientProfileLayout({
  header,
  user,
  palette,
  accompaniment,
  orientations,
  preferences,
  support,
  security,
  overlay,
}: PatientProfileLayoutProps) {
  return (
    <Screen>
      {header}
      <View style={styles.pageIntro}>
        <Text accessibilityRole="header" style={styles.pageHeading}>Meu perfil</Text>
        <Text style={styles.pageDescription}>Gerencie suas informações e preferências no Acolira.</Text>
      </View>

      <ProfileIdentity user={user} palette={palette} />

      <View style={[styles.careAccent, { borderLeftColor: palette.strong, backgroundColor: palette.faint }]}>
        <Text style={[styles.careEyebrow, { color: palette.strong }]}>SEU ACOMPANHAMENTO</Text>
        {accompaniment}
      </View>

      <ProfileSection title="Meus cuidados">
        {preferences}
        {orientations}
        {support}
      </ProfileSection>

      <ProfileSection title="Privacidade e segurança">
        {security}
      </ProfileSection>

      {overlay}
    </Screen>
  );
}

const styles = StyleSheet.create({
  pageIntro: { gap: 5, marginTop: 1, marginBottom: 4 },
  pageHeading: { fontSize: 29, lineHeight: 36, fontWeight: "800", letterSpacing: -0.7, color: colors.text },
  pageDescription: { fontSize: 14, lineHeight: 21, color: colors.textMuted, maxWidth: 360 },
  identity: {
    flexDirection: "row", alignItems: "center", gap: 14,
    paddingVertical: 18, paddingHorizontal: 17,
    minHeight: 112, borderRadius: 22,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    shadowColor: "#16392D", shadowOpacity: 0.045, shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 }, elevation: 1,
  },
  avatar: { width: 60, height: 60, borderRadius: 30, alignItems: "center", justifyContent: "center" },
  avatarLetter: { fontSize: 23, lineHeight: 30, fontWeight: "700" },
  identityCopy: { flex: 1, minWidth: 0, gap: 3 },
  accountName: { fontSize: 17, fontWeight: "800", lineHeight: 24, color: colors.text },
  email: { fontSize: 13, lineHeight: 19, color: colors.textMuted },
  verificationRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3 },
  verification: { fontSize: 12, lineHeight: 18, color: colors.positive, fontWeight: "700" },
  unverified: { color: colors.warning },
  careAccent: {
    borderLeftWidth: 4, borderRadius: 20,
    paddingVertical: 11, paddingHorizontal: 10,
    gap: 5,
  },
  careEyebrow: { fontSize: 10, lineHeight: 15, fontWeight: "800", letterSpacing: 1.1, marginLeft: 5 },
  section: { gap: 11, marginTop: 8 },
  sectionHeading: { fontSize: 18, lineHeight: 25, fontWeight: "800", color: colors.text, letterSpacing: -0.3 },
  sectionContents: { gap: 9 },
});
