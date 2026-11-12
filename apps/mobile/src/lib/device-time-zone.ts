import { api } from "@/lib/api";
import { createDeviceTimeZoneSync, getDeviceTimeZone, type TimeZoneSource, type TimeZoneView } from "@/lib/time-zone";

export function putTimeZone(timeZone: string, source: TimeZoneSource): Promise<TimeZoneView> {
  return api<TimeZoneView>("/me/time-zone", { method: "PUT", body: JSON.stringify({ timeZone, source }) });
}

/** Volta ao automático: limpa o valor guardado e reenvia o fuso do aparelho. */
export async function resetToAutomaticTimeZone(): Promise<TimeZoneView> {
  await api<void>("/me/time-zone", { method: "DELETE" });
  const device = getDeviceTimeZone();
  return device ? putTimeZone(device, "DEVICE") : { timeZone: null, source: null };
}

/** Sincronização do fuso do aparelho (uma por mudança, nunca sobre ajuste manual). */
export const deviceTimeZoneSync = createDeviceTimeZoneSync({
  device: getDeviceTimeZone,
  put: timeZone => putTimeZone(timeZone, "DEVICE"),
});
