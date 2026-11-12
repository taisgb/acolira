import { useEffect, useState } from "react";
import * as ImagePicker from "expo-image-picker";
import { Alert, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { api, apiBinary } from "@/lib/api";
import { ProfessionalPhotoAvatar } from "@/features/professional/profile/components/ProfessionalPhotoAvatar";
import type { Subscription } from "@/lib/types";
import { Card, ErrorText, Screen, SectionHeader, Subtitle, Title, uiStyles } from "@/shared/ui";
import { ProductFeedbackSheet } from "@/features/feedback/components/ProductFeedback";
import { ProfessionalAboutSheet } from "@/features/help/components/ProfessionalAboutSheet";
import { SettingsList, SettingsRow } from "@/features/profile/components/ProfileSettings";
import { BiometricSetting } from "@/features/security/components/BiometricSetting";
import { useOnboarding } from "@/providers/onboarding-provider";
import { PushNotificationSetting } from "@/features/notifications/components/PushNotificationCard";
import { useAuth } from "@/providers/auth-provider";
import { spacing } from "@/theme/tokens";
import { ChangePasswordSheet } from "@/features/security/components/ChangePasswordSheet";
import { TimeZoneSheet, useTimeZoneSummary } from "@/features/profile/components/TimeZoneSheet";
import { useProfessionalVisualTheme } from "@/features/professional-space/model/use-professional-visual-theme";

function statusLabel(status: string) {
  if (status === "TRIALING") return "Período de teste";
  if (status === "BETA") return "Programa Beta";
  if (status === "GUEST") return "Convidado";
  if (status === "ACTIVE") return "Ativo";
  if (status === "PAST_DUE") return "Pagamento pendente";
  if (status === "CANCELED") return "Cancelamento solicitado";
  if (status === "EXPIRED") return "Expirado";
  if (status === "SUSPENDED") return "Suspenso";
  return status;
}

export default function PsychologistProfile() {
  const router = useRouter();
  const { user, logout, logoutAll } = useAuth();
  const { openIntro } = useOnboarding();
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [error, setError] = useState("");
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [timeZoneOpen, setTimeZoneOpen] = useState(false);
  const timeZoneSummary = useTimeZoneSummary();
  const theme = useProfessionalVisualTheme();
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoRevision, setPhotoRevision] = useState(0);

  const selectProfessionalPhoto = async () => {
    if (photoBusy) return;
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Acesso às fotos", "Autorize o acesso à galeria para escolher sua foto.");
        return;
      }
      const selected = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.85, base64: true,
      });
      if (selected.canceled) return;
      const encoded = selected.assets?.[0]?.base64;
      if (!encoded) return;
      if (encoded.length > 7_100_000) {
        Alert.alert("Imagem muito grande", "Escolha uma imagem menor.");
        return;
      }
      const binary = atob(encoded);
      if (binary.length > 5_242_880) {
        Alert.alert("Imagem muito grande", "Escolha uma imagem menor.");
        return;
      }
      const buffer = new ArrayBuffer(binary.length);
      const bytes = new Uint8Array(buffer);
      for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
      setPhotoBusy(true);
      const status = await apiBinary<{ available: true; version: number }>(
        "/me/professional-photo", buffer, "application/octet-stream",
      );
      setPhotoRevision(status.version);
    } catch {
      Alert.alert("Não foi possível atualizar sua foto", "Confira a imagem e tente novamente.");
    } finally {
      setPhotoBusy(false);
    }
  };

  const removeProfessionalPhoto = async () => {
    if (photoBusy) return;
    setPhotoBusy(true);
    try {
      await api<{ available: false; version: 0 }>("/me/professional-photo", { method: "DELETE" });
      setPhotoRevision(previous => previous + 1);
    } catch {
      Alert.alert("Não foi possível remover sua foto", "Tente novamente.");
    } finally {
      setPhotoBusy(false);
    }
  };

  const openPhotoOptions = () => {
    if (photoBusy) return;
    Alert.alert("Foto de perfil", "Escolha uma foto pessoal para seu perfil. O logo do Espaço Profissional é configurado separadamente.", [
      { text: "Escolher foto", onPress: () => { void selectProfessionalPhoto(); } },
      { text: "Remover foto", style: "destructive", onPress: () => { void removeProfessionalPhoto(); } },
      { text: "Cancelar", style: "cancel" },
    ]);
  };

  useEffect(() => {
    void api<Subscription>("/subscriptions/me")
      .then(setSubscription)
      .catch((e) => setError(e instanceof Error ? e.message : "Não foi possível carregar o plano."));
  }, []);

  const planDescription = subscription
    ? `${subscription.plan_name} · ${statusLabel(subscription.status)}`
    : "Consulte seu plano, assinatura e cobranças";

  return (
    <Screen>
      <Title>Configurações</Title>
      <Subtitle>Gerencie sua conta profissional, preferências e privacidade.</Subtitle>

      <Card>
        <View style={styles.identity}>
          <View style={styles.avatar}>
            <ProfessionalPhotoAvatar
              initials={user?.displayName?.trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0)).join("") ?? ""}
              size={46}
              revision={photoRevision}
            />
          </View>
          <View style={styles.identityCopy}>
            <Text style={uiStyles.cardTitle}>{user?.displayName}</Text>
            <Text style={uiStyles.muted}>Profissional de psicologia</Text>
            <Text style={uiStyles.muted}>{user?.email}</Text>
          </View>
        </View>
      </Card>

      {error ? <ErrorText message={error} /> : null}

      <SectionHeader title="Conta profissional" />
      <SettingsList>
        <SettingsRow
          icon="camera-outline"
          title={photoBusy ? "Atualizando foto..." : "Foto de perfil"}
          description="Adicionar, alterar ou remover sua fotografia"
          onPress={openPhotoOptions}
        />
        <SettingsRow
          icon="card-outline"
          last
          title="Plano e pagamentos"
          description={planDescription}
          onPress={() => router.push("/(psychologist)/account/billing" as never)}
        />
      </SettingsList>

      <SectionHeader title="Orientações" />
      <SettingsList>
        <SettingsRow
          icon="book-outline"
          title="Como usar o Acolira"
          description="Rever a apresentação dos recursos profissionais"
          onPress={openIntro}
          last
        />
      </SettingsList>

      <SectionHeader title="Preferências" />
      <SettingsList>
        <SettingsRow
          icon="time-outline"
          title="Fuso horário"
          description={timeZoneSummary}
          accentColor={theme.strong}
          onPress={() => setTimeZoneOpen(true)}
        />
        <PushNotificationSetting last />
      </SettingsList>

      <SectionHeader title="Ajuda e suporte" />
      <SettingsList>
        <SettingsRow
          icon="information-circle-outline"
          title="Sobre o Acolira"
          description="Central de Ajuda e informações do aplicativo"
          onPress={() => setAboutOpen(true)}
        />
        <SettingsRow
          icon="chatbubble-ellipses-outline"
          title="Enviar feedback do beta"
          description="Conte o que funcionou bem ou o que podemos melhorar"
          last
          onPress={() => setFeedbackOpen(true)}
        />
      </SettingsList>

      <SectionHeader title="Segurança" />
      <SettingsList>
        <SettingsRow
          icon="key-outline"
          title="Alterar senha"
          description="Atualize sua senha e encerre as sessões ativas"
          onPress={() => setChangePasswordOpen(true)}
        />
        <SettingsRow
          icon="mail-outline"
          title="Alterar e-mail"
          description="Use outro endereço para acessar, com confirmação por e-mail"
          onPress={() => router.push("/(psychologist)/email-change" as never)}
        />
        <BiometricSetting />
        <SettingsRow
          icon="log-out-outline"
          title="Sair deste dispositivo"
          description="Encerra somente esta sessão"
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
      <ChangePasswordSheet
        visible={changePasswordOpen}
        onClose={() => setChangePasswordOpen(false)}
      />

      <TimeZoneSheet visible={timeZoneOpen} onClose={() => setTimeZoneOpen(false)} accentColor={theme.strong} />

      <ProfessionalAboutSheet
        visible={aboutOpen}
        onClose={() => setAboutOpen(false)}
        onHelp={() => {
          setAboutOpen(false);
          setTimeout(() => router.push("/(psychologist)/help" as never), 320);
        }}
        onIntro={() => {
          setAboutOpen(false);
          setTimeout(openIntro, 320);
        }}
        onFeedback={() => {
          setAboutOpen(false);
          setTimeout(() => setFeedbackOpen(true), 320);
        }}
      />

      <ProductFeedbackSheet
        visible={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        route="/(psychologist)/(tabs)/profile"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  identityCopy: { flex: 1 },
  avatar: { width: 46, height: 46, borderRadius: 23, overflow: "hidden" },
});
