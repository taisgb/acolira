import {useAuth} from "@/providers/auth-provider";
import {ProfessionalNotificationSettings} from "@/features/professional/notifications/components/ProfessionalNotificationSettings";
import { useEffect, useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";
import { SettingsRow } from "@/features/profile/components/ProfileSettings";
import {
  enableRemoteNotifications,
  notificationPermissionStatus,
  notificationPreferenceEnabled,
  notificationRuntimeSupported,
  disableRemoteNotifications,
} from "@/lib/notifications";
import { hapticError, hapticSelection, hapticSuccess } from "@/lib/haptics";
import { colors, spacing } from "@/theme/tokens";

function description(status: string, enabled: boolean) {
  if (!notificationRuntimeSupported || status === "unsupported") return "Disponível no aplicativo instalado em Android ou iOS.";
  if (status === "denied") return "A permissão está bloqueada no sistema. Ajuste nas configurações do aparelho para ativar.";
  if (enabled) return "Ativadas neste dispositivo. As mensagens nunca incluem conteúdo clínico.";
  return "Receba avisos de novas metas, atividades e convites, sem nomes ou conteúdo clínico.";
}

export function PushNotificationSetting({ last = false }: { last?: boolean }) {
  const {user}=useAuth();
  const professional=user?.role==="PSYCHOLOGIST";
  const [status, setStatus] = useState("undetermined");
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setEnabled(false);setError("");
    void Promise.all([notificationPermissionStatus(), notificationPreferenceEnabled()])
      .then(([permission, preference]) => {
        if (!active) return;
        setStatus(permission);
        setEnabled(preference && permission === "granted");
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [user?.id]);

  async function change(next: boolean) {
    if (busy || !notificationRuntimeSupported) return;
    setBusy(true);
    setError("");
    hapticSelection();
    try {
      if (next) {
        const nextStatus = await enableRemoteNotifications();
        setStatus(nextStatus);
        const nextEnabled = nextStatus === "granted";
        setEnabled(nextEnabled);
        if (nextEnabled) hapticSuccess();
        else {
          setError("A permissão de notificações não foi concedida no aparelho.");
          hapticError();
        }
      } else {
        await disableRemoteNotifications();
        setEnabled(false);
        hapticSuccess();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível atualizar as notificações.");
      hapticError();
    } finally {
      setBusy(false);
    }
  }

  return (
    <View>
      <SettingsRow
        icon="notifications-outline"
        title="Notificações"
        description={professional&&!enabled&&notificationRuntimeSupported&&status!=="denied"?"Avisos do acompanhamento, sem nomes ou conteúdo clínico.":description(status, enabled)}
        last={last && !error}
        trailing={
          <Switch
            accessibilityLabel="Ativar ou desativar notificações do Acolira"
            accessibilityState={{ checked: enabled, disabled: busy || !notificationRuntimeSupported }}
            value={enabled}
            disabled={busy || !notificationRuntimeSupported}
            onValueChange={(value) => void change(value)}
            trackColor={{ false: colors.border, true: colors.primarySoft }}
            thumbColor={enabled ? colors.primary : colors.surface}
          />
        }
      />
      {professional?<ProfessionalNotificationSettings key={user?.id}/>:null}
      {error ? (
        <View style={[styles.error, last && styles.errorLast]} accessibilityRole="alert">
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}
    </View>
  );
}

// Compatibilidade temporária para imports antigos durante a transição da tela de Perfil.
export function PushNotificationCard() {
  return <PushNotificationSetting last />;
}

const styles = StyleSheet.create({
  error: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  errorLast: { borderBottomWidth: 0 },
  errorText: { color: colors.danger, fontSize: 12, lineHeight: 17 },
});
