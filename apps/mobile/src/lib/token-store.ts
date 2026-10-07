import { deleteDeviceSecret, readDeviceSecret, writeDeviceSecret } from "./device-storage";

const REFRESH_TOKEN = "acolira.refresh-token";
const REFRESH_EXPIRES = "acolira.refresh-expires-at";

export const tokenStore = {
  async readRefreshToken() {
    return readDeviceSecret(REFRESH_TOKEN);
  },
  async writeRefreshToken(token: string, expiresAt: string) {
    await Promise.all([
      writeDeviceSecret(REFRESH_TOKEN, token),
      writeDeviceSecret(REFRESH_EXPIRES, expiresAt),
    ]);
  },
  async clear() {
    await Promise.all([
      deleteDeviceSecret(REFRESH_TOKEN),
      deleteDeviceSecret(REFRESH_EXPIRES),
    ]);
  },
};
