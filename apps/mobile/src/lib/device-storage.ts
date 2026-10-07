import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

const previewMemory = new Map<string, string>();
const secureOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY } as const;

export async function readDeviceSecret(key: string) {
  if (Platform.OS === "web") return previewMemory.get(key) ?? null;
  return SecureStore.getItemAsync(key);
}

export async function writeDeviceSecret(key: string, value: string) {
  if (Platform.OS === "web") {
    previewMemory.set(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value, secureOptions);
}

export async function deleteDeviceSecret(key: string) {
  if (Platform.OS === "web") {
    previewMemory.delete(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}
