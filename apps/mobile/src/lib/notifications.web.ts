export const SAFE_NOTIFICATION_ROUTES = new Set([
  "/(patient)/(tabs)",
  "/(patient)/(tabs)/tools",
  "/(patient)/(tabs)/session",
  "/(patient)/(tabs)/history",
  "/(psychologist)/(tabs)",
  "/(psychologist)/(tabs)/patients",
]);

export const notificationRuntimeSupported = false;

export async function notificationPermissionStatus() { return "unsupported"; }
export async function requestNotificationPermission() { return "unsupported"; }
export function safeNotificationRoute(value: unknown) { return typeof value === "string" && SAFE_NOTIFICATION_ROUTES.has(value) ? value : null; }
export function observeNotificationNavigation(_onRoute: (route: string) => void) { return () => undefined; }
export async function notificationPreferenceEnabled() { return false; }
export async function enableRemoteNotifications() { return "unsupported"; }
export async function syncPushRegistrationIfGranted() { return; }
export async function unregisterCurrentPushDevice() { return; }

export async function disableRemoteNotifications() { return; }
