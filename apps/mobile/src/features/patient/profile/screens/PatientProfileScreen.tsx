import { useState } from "react";
import { Alert } from "react-native";
import { router } from "expo-router";
import { useAuth } from "@/providers/auth-provider";
import { useProfessionalSpace } from "@/providers/professional-space-provider";
import { useOnboarding } from "@/providers/onboarding-provider";
import { ProductFeedbackSheet } from "@/features/feedback/components/ProductFeedback";
import { BiometricSetting } from "@/features/security/components/BiometricSetting";
import { PushNotificationSetting } from "@/features/notifications/components/PushNotificationCard";
import { PatientEditorialSpaceHeader } from "@/features/professional-space/components/PatientEditorialSpaceHeader";
import { PatientProfileLayout } from "@/features/patient/profile/components/PatientProfileLayout";
import { TimeZoneSheet, useTimeZoneSummary } from "@/features/profile/components/TimeZoneSheet";
import { ProfileGroup, ProfileItem } from "@/features/patient/profile/components/ProfileSettingsGroup";

export default function ProfileScreen() {
  const { user, logout, logoutAll } = useAuth();
  const { palette } = useProfessionalSpace();
  const { openIntro, openGuidance, hasGuidance } = useOnboarding();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [timeZoneOpen, setTimeZoneOpen] = useState(false);
  const timeZoneSummary = useTimeZoneSummary();

  return (
    <PatientProfileLayout
      header={<PatientEditorialSpaceHeader />}
      user={user}
      palette={palette}
      accompaniment={
        <ProfileGroup>
          <ProfileItem
            icon="people-outline"
            title="Meu acompanhamento"
            description="Vínculo profissional, histórico compartilhado e consentimentos"
            accentColor={palette.strong}
            last
            onPress={() => router.push("/(patient)/relationships")}
          />
        </ProfileGroup>
      }
      orientations={
        <ProfileGroup>
          <ProfileItem
            icon="book-outline"
            title="Como usar o Acolira"
            description="Rever a apresentação dos recursos do aplicativo"
            accentColor={palette.strong}
            last={!hasGuidance}
            onPress={openIntro}
          />
          {hasGuidance ? (
            <ProfileItem
              icon="chatbubble-ellipses-outline"
              title="Orientação da psicóloga"
              description="Rever a mensagem do seu espaço profissional"
              accentColor={palette.strong}
              last
              onPress={openGuidance}
            />
          ) : null}
        </ProfileGroup>
      }
      preferences={
        <ProfileGroup>
          <ProfileItem
            icon="time-outline"
            title="Fuso horário"
            description={timeZoneSummary}
            accentColor={palette.strong}
            onPress={() => setTimeZoneOpen(true)}
          />
          <PushNotificationSetting last />
        </ProfileGroup>
      }
      support={
        <ProfileGroup>
          <ProfileItem
            icon="chatbubble-ellipses-outline"
            title="Enviar feedback do beta"
            description="Conte o que funcionou bem ou o que podemos melhorar"
            accentColor={palette.strong}
            last
            onPress={() => setFeedbackOpen(true)}
          />
        </ProfileGroup>
      }
      security={
        <ProfileGroup>
          <BiometricSetting accentColor={palette.strong} />
          <ProfileItem
            icon="log-out-outline"
            title="Sair deste dispositivo"
            description="Encerra somente esta sessão"
            accentColor={palette.strong}
            onPress={() => void logout()}
          />
          <ProfileItem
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
        </ProfileGroup>
      }
      overlay={
        <>
        <TimeZoneSheet visible={timeZoneOpen} onClose={() => setTimeZoneOpen(false)} accentColor={palette.strong} />
        <ProductFeedbackSheet
          visible={feedbackOpen}
          onClose={() => setFeedbackOpen(false)}
          route="/(patient)/(tabs)/profile"
          accentColor={palette.strong}
        />
        </>
      }
    />
  );
}
