import * as SecureStore from "expo-secure-store";
import { uuidV7 } from "./id";

const INSTALLATION_KEY = "acolira.installation.id";
export async function installationId() {
  const existing = await SecureStore.getItemAsync(INSTALLATION_KEY);
  if (existing) return existing;
  const created = uuidV7();
  await SecureStore.setItemAsync(INSTALLATION_KEY, created, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  return created;
}
