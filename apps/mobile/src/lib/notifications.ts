import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { api } from "./api";
import { installationId } from "./installation";
import { mobileEnvironment } from "./environment";
import { readDeviceSecret, writeDeviceSecret } from "./device-storage";

export const SAFE_NOTIFICATION_ROUTES = new Set([
  "/(patient)/(tabs)",
  "/(patient)/(tabs)/tools",
  "/(patient)/(tabs)/session",
  "/(patient)/(tabs)/history",
  "/(psychologist)/(tabs)",
  "/(psychologist)/(tabs)/patients",
]);

const PUSH_PREFERENCE_KEY = "acolira_push_notifications_enabled_v1";

export const notificationRuntimeSupported =
  Platform.OS === "android" || Platform.OS === "ios";

if (notificationRuntimeSupported) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: false,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

export async function notificationPermissionStatus() {
  if (!notificationRuntimeSupported) return "unsupported";
  return (await Notifications.getPermissionsAsync()).status;
}

async function ensureAndroidChannel() {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("acolira-general", {
      name: "Acolira",
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: null,
      vibrationPattern: [0, 180],
    });
  }
}

export async function requestNotificationPermission() {
  if (!notificationRuntimeSupported) return "unsupported";
  await ensureAndroidChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.status === "granted") return current.status;
  return (await Notifications.requestPermissionsAsync()).status;
}

export function safeNotificationRoute(value: unknown) {
  return typeof value === "string" && SAFE_NOTIFICATION_ROUTES.has(value)
    ? value
    : null;
}

export function observeNotificationNavigation(
  onRoute: (route: string) => void,
) {
  if (!notificationRuntimeSupported) return () => undefined;

  const redirect = (notification: Notifications.Notification) => {
    const route = safeNotificationRoute(notification.request.content.data?.url);
    if (route) onRoute(route);
  };

  try {
    const previous = Notifications.getLastNotificationResponse();
    if (previous?.notification) redirect(previous.notification);
  } catch {
    // Preview/runtimes sem suporte não devem derrubar a navegação.
  }

  const subscription = Notifications.addNotificationResponseReceivedListener(
    (response) => redirect(response.notification),
  );

  return () => subscription.remove();
}

async function registerCurrentInstallation() {
  if (!notificationRuntimeSupported) return;
  if (!mobileEnvironment.easProjectId) {
    throw new Error("Registro remoto ainda não foi configurado para este build.");
  }

  await ensureAndroidChannel();
  const token = (
    await Notifications.getExpoPushTokenAsync({
      projectId: mobileEnvironment.easProjectId,
    })
  ).data;

  await api("/me/push-device", {
    method: "PUT",
    body: JSON.stringify({
      installationId: await installationId(),
      platform: Platform.OS === "ios" ? "IOS" : "ANDROID",
      provider: "EXPO",
      token,
      appVersion: mobileEnvironment.appVersion,
    }),
  });
}

export async function notificationPreferenceEnabled() {
  if (!notificationRuntimeSupported) return false;
  const stored = await readDeviceSecret(PUSH_PREFERENCE_KEY);
  if (stored === "false") return false;
  if (stored === "true") return true;
  return (await notificationPermissionStatus()) === "granted";
}

export async function enableRemoteNotifications() {
  const status = await requestNotificationPermission();
  if (status !== "granted") {
    await writeDeviceSecret(PUSH_PREFERENCE_KEY, "false");
    return status;
  }
  await registerCurrentInstallation();
  await writeDeviceSecret(PUSH_PREFERENCE_KEY, "true");
  return status;
}

export async function syncPushRegistrationIfGranted() {
  if (!notificationRuntimeSupported) return;
  if (!(await notificationPreferenceEnabled())) return;
  const status = await notificationPermissionStatus();
  if (status !== "granted" || !mobileEnvironment.easProjectId) return;
  await registerCurrentInstallation();
}

export async function unregisterCurrentPushDevice() {
  if (!notificationRuntimeSupported) return;
  const id = await installationId();
  await api<void>("/me/push-device", {
    method: "DELETE",
    body: JSON.stringify({ installationId: id }),
  });
}

export async function disableRemoteNotifications() {
  if (!notificationRuntimeSupported) return;
  await unregisterCurrentPushDevice();
  await writeDeviceSecret(PUSH_PREFERENCE_KEY, "false");
}
