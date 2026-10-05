import * as SecureStore from "expo-secure-store";

const REFRESH_TOKEN = "acolira.refresh-token";
const REFRESH_EXPIRES = "acolira.refresh-expires-at";

export const tokenStore = {
  async readRefreshToken() {
    return SecureStore.getItemAsync(REFRESH_TOKEN);
  },
  async writeRefreshToken(token: string, expiresAt: string) {
    await Promise.all([
      SecureStore.setItemAsync(REFRESH_TOKEN, token, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      }),
      SecureStore.setItemAsync(REFRESH_EXPIRES, expiresAt, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      }),
    ]);
  },
  async clear() {
    await Promise.all([
      SecureStore.deleteItemAsync(REFRESH_TOKEN),
      SecureStore.deleteItemAsync(REFRESH_EXPIRES),
    ]);
  },
};
