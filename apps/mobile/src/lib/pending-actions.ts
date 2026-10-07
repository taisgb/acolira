import { deleteDeviceSecret, readDeviceSecret, writeDeviceSecret } from "./device-storage";

const INVITE_KEY = "acolira.pending.invitation";

export async function savePendingInvitation(token: string) {
  await writeDeviceSecret(INVITE_KEY, token);
}

export async function readPendingInvitation() {
  return readDeviceSecret(INVITE_KEY);
}

export async function clearPendingInvitation() {
  await deleteDeviceSecret(INVITE_KEY);
}
