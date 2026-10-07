const previewMemory = new Map<string, string>();

export async function readDeviceSecret(key: string) {
  return previewMemory.get(key) ?? null;
}

export async function writeDeviceSecret(key: string, value: string) {
  previewMemory.set(key, value);
}

export async function deleteDeviceSecret(key: string) {
  previewMemory.delete(key);
}
