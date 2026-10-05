import * as SecureStore from "expo-secure-store";

const INVITE_KEY = "acolira.pending.invitation";

export async function savePendingInvitation(token: string) {
  await SecureStore.setItemAsync(INVITE_KEY, token, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function readPendingInvitation() {
  return SecureStore.getItemAsync(INVITE_KEY);
}

export async function clearPendingInvitation() {
  await SecureStore.deleteItemAsync(INVITE_KEY);
}
