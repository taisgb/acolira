import { useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Card, Screen, SectionHeader, Subtitle, Title, uiStyles } from "@/shared/ui";
import { PatientSpaceBar, ProfessionalSpaceMark } from "@/features/professional-space/components/ProfessionalSpaceBrand";
import { ProductFeedbackSheet } from "@/features/feedback/components/ProductFeedback";
import { SettingsList, SettingsRow } from "@/features/profile/components/ProfileSettings";
import { BiometricSetting } from "@/features/security/components/BiometricSetting";
import { useOnboarding } from "@/providers/onboarding-provider";
import { PushNotificationSetting } from "@/features/notifications/components/PushNotificationCard";
import { useAuth } from "@/providers/auth-provider";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import { colors, radius, spacing } from "@/theme/tokens";

export default function ProfileScreen() {
  const { user, logout, logoutAll } = useAuth();
  const { space, palette } = useProfessionalSpace();
  const { openIntro, openGuidance, hasGuidance } = useOnboarding();
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  return (
    <Screen>
      <PatientSpaceBar />
      <Title>Perfil</Title>
      <Subtitle>Conta, preferências e acompanhamento.</Subtitle>

      <Card>
        <View style={styles.identity}>
          <View style={[styles.avatar, { backgroundColor: palette.faint }]}>
            <Text style={[styles.avatarText, { color: palette.strong }]}>{user?.displayName?.slice(0, 1).toUpperCase()}</Text>
          </View>
          <View style={styles.flex}>
            <Text style={uiStyles.cardTitle}>{user?.displayName}</Text>
            <Text style={uiStyles.muted}>{user?.email}</Text>
            <Text style={[styles.verified, !user?.emailVerified && styles.unverified]}>
              {user?.emailVerified ? "E-mail verificado" : "E-mail ainda não verificado"}
            </Text>
          </View>
        </View>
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
      <SettingsList>
        <SettingsRow
          icon="people-outline"
          title="Meu acompanhamento"
          description="Vínculo profissional, histórico compartilhado e consentimentos"
          accentColor={palette.strong}
          last
          onPress={() => router.push("/(patient)/relationships")}
        />
      </SettingsList>

      <SectionHeader title="Orientações" />
      <SettingsList>
        <SettingsRow
          icon="book-outline"
          title="Como usar o Acolira"
          description="Rever a apresentação dos recursos do aplicativo"
          accentColor={palette.strong}
          onPress={openIntro}
          last={!hasGuidance}
        />
        {hasGuidance ? (
          <SettingsRow
            icon="chatbubble-ellipses-outline"
            title="Orientação da psicóloga"
            description="Rever a mensagem do seu espaço profissional"
            accentColor={palette.strong}
            onPress={openGuidance}
            last
          />
        ) : null}
      </SettingsList>

      <SectionHeader title="Preferências" />
      <SettingsList>
        <PushNotificationSetting last />
      </SettingsList>

      <SectionHeader title="Ajuda e suporte" />
      <SettingsList>
        <SettingsRow
          icon="chatbubble-ellipses-outline"
          title="Enviar feedback do beta"
          description="Conte o que funcionou bem ou o que podemos melhorar"
          accentColor={palette.strong}
          last
          onPress={() => setFeedbackOpen(true)}
        />
      </SettingsList>

      <SectionHeader title="Segurança" />
      <SettingsList>
        <BiometricSetting />
        <SettingsRow
          icon="log-out-outline"
          title="Sair deste dispositivo"
          description="Encerra somente esta sessão"
          accentColor={palette.strong}
          onPress={() => void logout()}
        />
        <SettingsRow
          icon="shield-outline"
          title="Sair de todos os dispositivos"
          description="Revoga todas as sessões ativas da sua conta"
          danger
          last
          onPress={() => void logoutAll().catch(() => Alert.alert(
            "Outras sessões não encerradas",
            "Não foi possível confirmar a revogação. Tente novamente. Você também pode sair apenas deste dispositivo.",
          ))}
        />
      </SettingsList>

      <ProductFeedbackSheet
        visible={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        route="/(patient)/(tabs)/profile"
        accentColor={palette.strong}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  avatar: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  avatarText: { fontWeight: "800", fontSize: 17 },
  verified: { color: colors.positive, fontSize: 11, lineHeight: 16, fontWeight: "700", marginTop: 2 },
  unverified: { color: colors.warning },
  flex: { flex: 1 },
  careCard: { minHeight: 78, flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: radius.md, borderWidth: 1 },
  careCopy: { flex: 1, minWidth: 0, gap: 2 },
  careKicker: { fontSize: 9, lineHeight: 12, fontWeight: "900", letterSpacing: 0.8 },
  careName: { color: colors.text, fontSize: 16, lineHeight: 21, fontWeight: "800" },
  careProfessional: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
});
