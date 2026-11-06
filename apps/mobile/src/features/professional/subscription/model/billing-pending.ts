import { deleteDeviceSecret, readDeviceSecret, writeDeviceSecret } from "@/lib/device-storage";

const STORAGE_KEY = "acolira.billing.pending-checkout";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type PendingCheckout = {
  key: string;
  priceId: string;
};

export async function readPendingCheckout(): Promise<PendingCheckout | null> {
  try {
    const raw = await readDeviceSecret(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingCheckout>;
    if (typeof parsed.key !== "string" || typeof parsed.priceId !== "string") return null;
    if (!UUID.test(parsed.key) || !UUID.test(parsed.priceId)) return null;
    return { key: parsed.key, priceId: parsed.priceId };
  } catch {
    return null;
  }
}

export async function writePendingCheckout(value: PendingCheckout) {
  await writeDeviceSecret(STORAGE_KEY, JSON.stringify(value));
}

export async function clearPendingCheckout() {
  await deleteDeviceSecret(STORAGE_KEY);
}
