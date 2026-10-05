import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { api } from "./api";
import { installationId } from "./installation";
import { mobileEnvironment } from "./environment";

export const SAFE_NOTIFICATION_ROUTES = new Set([
  "/(patient)/(tabs)",
  "/(patient)/(tabs)/tools",
  "/(patient)/(tabs)/session",
  "/(patient)/(tabs)/history",
  "/(psychologist)/(tabs)",
  "/(psychologist)/(tabs)/patients",
]);

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound:false, shouldSetBadge:false, shouldShowBanner:true, shouldShowList:true }),
});

export async function notificationPermissionStatus() { return (await Notifications.getPermissionsAsync()).status; }
async function ensureAndroidChannel() {
  if (Platform.OS === "android") await Notifications.setNotificationChannelAsync("acolira-general", { name:"Acolira", importance:Notifications.AndroidImportance.DEFAULT, sound:null, vibrationPattern:[0,180] });
}
export async function requestNotificationPermission() {
  await ensureAndroidChannel();
  const current=await Notifications.getPermissionsAsync();
  if(current.status==="granted")return current.status;
  return (await Notifications.requestPermissionsAsync()).status;
}
export function safeNotificationRoute(value:unknown){return typeof value==="string"&&SAFE_NOTIFICATION_ROUTES.has(value)?value:null;}

async function registerCurrentInstallation() {
  if (!mobileEnvironment.easProjectId) throw new Error("Registro remoto ainda não foi configurado para este build.");
  await ensureAndroidChannel();
  const token=(await Notifications.getExpoPushTokenAsync({projectId:mobileEnvironment.easProjectId})).data;
  await api("/me/push-device",{method:"PUT",body:JSON.stringify({
    installationId:await installationId(),
    platform:Platform.OS==="ios"?"IOS":"ANDROID",
    provider:"EXPO",
    token,
    appVersion:mobileEnvironment.appVersion,
  })});
}
export async function enableRemoteNotifications() {
  const status=await requestNotificationPermission();
  if(status!=="granted")return status;
  await registerCurrentInstallation();
  return status;
}
export async function syncPushRegistrationIfGranted() {
  const status=await notificationPermissionStatus();
  if(status!=="granted"||!mobileEnvironment.easProjectId)return;
  await registerCurrentInstallation();
}
export async function unregisterCurrentPushDevice() {
  const id=await installationId();
  await api<void>("/me/push-device",{method:"DELETE",body:JSON.stringify({installationId:id})});
}
