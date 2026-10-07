import { readDeviceSecret, writeDeviceSecret } from "./device-storage";
import { uuidV7 } from "./id";

const INSTALLATION_KEY = "acolira.installation.id";

export async function installationId() {
  const existing = await readDeviceSecret(INSTALLATION_KEY);
  if (existing) return existing;
  const created = uuidV7();
  await writeDeviceSecret(INSTALLATION_KEY, created);
  return created;
}
