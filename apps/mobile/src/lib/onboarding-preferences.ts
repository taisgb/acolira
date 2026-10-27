import { readDeviceSecret, writeDeviceSecret } from "@/lib/device-storage";

/** Preferências de apresentação locais ao dispositivo, isoladas por usuário e vínculo. */
export function introPreferenceKey(role: "PATIENT" | "PSYCHOLOGIST", userId: string) {
  return `acolira.intro.v1.${role}.${userId}`;
}

export function guidancePreferenceKey(userId: string, relationshipId: string) {
  return `acolira.guidance.v1.${userId}.${relationshipId}`;
}

export async function isPresentationHidden(key: string): Promise<boolean> {
  try {
    return (await readDeviceSecret(key)) === "hidden";
  } catch {
    // Falhas de armazenamento não devem ocultar conteúdo importante automaticamente.
    return false;
  }
}

export async function hidePresentation(key: string) {
  await writeDeviceSecret(key, "hidden");
}
