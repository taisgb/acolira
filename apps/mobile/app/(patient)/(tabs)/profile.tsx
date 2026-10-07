import { Alert, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Card, Screen, SectionHeader, Subtitle, TextButton, Title, uiStyles } from "@/components/ui";
import { PatientSpaceBar, ProfessionalSpaceMark } from "@/components/professional-space-brand";
import { PushNotificationCard } from "@/components/push-notification-card";
import { useAuth } from "@/providers/auth-provider";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import { colors, radius, spacing } from "@/theme/tokens";

export default function ProfileScreen() {
  const { user, logout, logoutAll } = useAuth();
  const { space, palette } = useProfessionalSpace();

  return (
    <Screen>
      <PatientSpaceBar />
      <Title>Perfil</Title>
      <Subtitle>Conta, acompanhamento e segurança.</Subtitle>

      <Card>
        <View style={styles.identity}>
          <View style={[styles.avatar, { backgroundColor: palette.faint }]}>
            <Text style={[styles.avatarText, { color: palette.strong }]}>{user?.displayName?.slice(0, 1).toUpperCase()}</Text>
          </View>
          <View style={styles.flex}>
            <Text style={uiStyles.cardTitle}>{user?.displayName}</Text>
            <Text style={uiStyles.muted}>{user?.email}</Text>
          </View>
        </View>
        <Text style={styles.verified}>{user?.emailVerified ? "E-mail verificado" : "E-mail ainda não verificado"}</Text>
      </Card>

      <SectionHeader title="Acompanhamento" />
      {space ? (
        <View style={[styles.careCard, { backgroundColor: palette.faint, borderColor: palette.border }]}>
          <ProfessionalSpaceMark size={48} />
          <View style={styles.careCopy}>
            <Text style={[styles.careKicker, { color: palette.strong }]}>SEU ESPAÇO</Text>
            <Text style={styles.careName}>{space.spaceName}</Text>
            <Text style={styles.careProfessional}>Acompanhamento com {space.professionalName}</Text>
          </View>
        </View>
      ) : null}
      <TextButton accentColor={palette.strong} onPress={() => router.push("/(patient)/relationships")}>Meu acompanhamento e consentimentos →</TextButton>

      <SectionHeader title="Notificações" />
      <PushNotificationCard />

      <SectionHeader title="Segurança" />
      <View style={styles.security}>
        <TextButton accentColor={palette.strong} onPress={() => void logout()}>Sair deste dispositivo</TextButton>
        <TextButton danger onPress={() => void logoutAll().catch(() => Alert.alert("Outras sessões não encerradas", "Não foi possível confirmar a revogação. Tente novamente. Você também pode sair apenas deste dispositivo."))}>Sair de todos os dispositivos</TextButton>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primaryFaint, alignItems: "center", justifyContent: "center" },
  avatarText: { color: colors.primary, fontWeight: "800" },
  verified: { color: colors.positive, fontSize: 12, fontWeight: "700" },
  security: { gap: spacing.xs },
  flex: { flex: 1 },
  careCard: { minHeight: 78, flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: radius.md, borderWidth: 1 },
  careCopy: { flex: 1, minWidth: 0, gap: 2 },
  careKicker: { fontSize: 9, lineHeight: 12, fontWeight: "900", letterSpacing: 0.8 },
  careName: { color: colors.text, fontSize: 16, lineHeight: 21, fontWeight: "800" },
  careProfessional: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
});
