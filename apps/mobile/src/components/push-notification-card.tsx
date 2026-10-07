import { useEffect, useState } from "react";
import { Text } from "react-native";
import { Button, Card, ErrorText, uiStyles } from "./ui";
import {
  enableRemoteNotifications,
  notificationPermissionStatus,
  notificationRuntimeSupported,
  unregisterCurrentPushDevice,
} from "@/lib/notifications";
import { hapticSelection, hapticSuccess } from "@/lib/haptics";

function permissionLabel(value: string) {
  if (value === "granted") return "permitida";
  if (value === "denied") return "negada";
  if (value === "unsupported") return "indisponível neste ambiente";
  return "não definida";
}

export function PushNotificationCard() {
  const [status, setStatus] = useState("undetermined");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [registered, setRegistered] = useState(false);

  useEffect(() => {
    void notificationPermissionStatus().then(setStatus).catch(() => undefined);
  }, []);

  async function enable() {
    setBusy(true);
    setError("");
    try {
      hapticSelection();
      const next = await enableRemoteNotifications();
      setStatus(next);
      setRegistered(next === "granted");
      if (next === "granted") hapticSuccess();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível ativar notificações.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setError("");
    try {
      hapticSelection();
      await unregisterCurrentPushDevice();
      setRegistered(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível desativar o dispositivo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Text style={uiStyles.cardTitle}>Notificações</Text>
      <Text style={uiStyles.muted}>
        Permissão do dispositivo: {permissionLabel(status)}. As notificações remotas usam texto genérico e nunca incluem emoção, comentário, resposta terapêutica ou outro conteúdo clínico.
      </Text>
      {!notificationRuntimeSupported ? <Text style={uiStyles.muted}>O preview no navegador não registra push. Valide esta função no aplicativo instalado.</Text> : null}
      {error ? <ErrorText message={error} /> : null}
      <Button variant="secondary" disabled={busy || !notificationRuntimeSupported} onPress={() => void enable()}>
        {busy ? "Atualizando…" : "Ativar notificações no Acolira"}
      </Button>
      {(registered || status === "granted") && notificationRuntimeSupported ? (
        <Button variant="secondary" disabled={busy} onPress={() => void disable()}>Desativar este dispositivo no Acolira</Button>
      ) : null}
      <Text style={uiStyles.muted}>A permissão do sistema operacional é gerenciada nas configurações do aparelho. Desativar aqui remove este dispositivo da entrega remota do Acolira.</Text>
    </Card>
  );
}
