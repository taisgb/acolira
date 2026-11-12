import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { api } from "./api";
import {
  deleteDeviceSecret,
  readDeviceSecret,
  writeDeviceSecret,
} from "./device-storage";

/**
 * Lembretes locais (sem Expo Push Token, sem worker e sem conteúdo clínico).
 * Agenda uma janela móvel de 30 dias em horários locais; o app renova
 * a janela ao ser aberto e cancela o dia corrente ao registrar uma emoção.
 */
export type EmotionReminderSettings = {
  enabled: boolean;
  hour: number;
  minute: number;
};

const PREFIX = "acolira_emotion_reminder_v1_";
const TODAY_PREFIX = "acolira_emotion_reminder_recorded_v1_";
const OWNER_KEY = "acolira_emotion_reminder_active_owner_v1";
const CHANNEL = "acolira-emotion-reminder";
const REMINDER_MARKER = "acoliraEmotionReminder";
const DEFAULT_SETTINGS: EmotionReminderSettings = {
  enabled: false,
  hour: 20,
  minute: 0,
};
const WINDOW_DAYS = 30;

let pending: Promise<void> = Promise.resolve();
function exclusive<T>(work: () => Promise<T>): Promise<T> {
  const next = pending.then(work, work);
  pending = next.then(() => undefined, () => undefined);
  return next;
}

function supported() {
  return Platform.OS === "android" || Platform.OS === "ios";
}
function keyFor(userId: string) {
  return `${PREFIX}${userId}`;
}
function recordedKey(userId: string) {
  return `${TODAY_PREFIX}${userId}`;
}
function dayKey(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function isValid(settings: EmotionReminderSettings) {
  return (
    Number.isInteger(settings.hour) && settings.hour >= 0 && settings.hour <= 23 &&
    Number.isInteger(settings.minute) && settings.minute >= 0 && settings.minute <= 59
  );
}

export async function readEmotionReminderSettings(userId: string): Promise<EmotionReminderSettings> {
  const raw = await readDeviceSecret(keyFor(userId));
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return { ...DEFAULT_SETTINGS };
    const row = value as Partial<EmotionReminderSettings>;
    const next = { enabled: row.enabled === true, hour: row.hour, minute: row.minute };
    if (typeof next.hour === "number" && typeof next.minute === "number" &&
        isValid(next as EmotionReminderSettings)) {
      return next as EmotionReminderSettings;
    }
  } catch { /* Configuração anterior inválida: adotar padrão seguro. */ }
  return { ...DEFAULT_SETTINGS };
}

export async function emotionReminderPermissionGranted() {
  if (!supported()) return false;
  return (await Notifications.getPermissionsAsync()).granted;
}

async function ensureChannel() {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: "Lembretes de registro emocional",
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: null,
      enableVibrate: false,
    });
  }
}

async function cancelAllAcoliraReminders() {
  if (!supported()) return;
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const ours = scheduled.filter((item) => item.content.data?.[REMINDER_MARKER] === true);
  await Promise.all(ours.map((item) =>
    Notifications.cancelScheduledNotificationAsync(item.identifier),
  ));
}

async function hasRecordToday(userId: string): Promise<boolean> {
  if ((await readDeviceSecret(recordedKey(userId))) === dayKey(new Date())) return true;
  const beginningOfDay = new Date();
  beginningOfDay.setHours(0, 0, 0, 0);
  try {
    const rows = await api<Array<{ id: string }>>(
      `/emotional-records?limit=1&offset=0&from=${encodeURIComponent(beginningOfDay.toISOString())}`,
    );
    return rows.length > 0;
  } catch {
    // Falha fechada: não enviar o lembrete de hoje sem verificar registros.
    // Os demais dias permanecem agendados e são atualizados ao abrir o app.
    return true;
  }
}

async function scheduleDays(settings: EmotionReminderSettings, skipToday: boolean) {
  const now = new Date();
  for (let days = 0; days < WINDOW_DAYS; days += 1) {
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days,
      settings.hour, settings.minute, 0, 0);
    if (target.getTime() <= now.getTime() || (days === 0 && skipToday)) continue;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "Um momento para você",
        body: "Se fizer sentido, registre como está se sentindo hoje no Acolira.",
        data: { [REMINDER_MARKER]: true, day: dayKey(target), url: "/(patient)/(tabs)" },
        sound: false,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: target,
        ...(Platform.OS === "android" ? { channelId: CHANNEL } : {}),
      },
    });
  }
}

async function rescheduleFor(userId: string, settings: EmotionReminderSettings) {
  await cancelAllAcoliraReminders();
  await deleteDeviceSecret(OWNER_KEY);
  if (!settings.enabled || !supported()) return;
  if (!(await emotionReminderPermissionGranted())) return;
  await ensureChannel();
  const skipToday = await hasRecordToday(userId);
  try {
    await scheduleDays(settings, skipToday);
    await writeDeviceSecret(OWNER_KEY, userId);
  } catch (error) {
    // Não deixar uma programação parcial sem controle.
    await cancelAllAcoliraReminders().catch(() => undefined);
    throw error;
  }
}

/** Restaura a programação somente para a conta de paciente em uso. */
export function syncEmotionReminderForAccount(userId: string | null) {
  return exclusive(async () => {
    if (!supported()) return;
    if (!userId) {
      await cancelAllAcoliraReminders();
      await deleteDeviceSecret(OWNER_KEY);
      return;
    }
    const settings = await readEmotionReminderSettings(userId);
    await rescheduleFor(userId, settings);
  });
}

/** Salva apenas neste aparelho. Ativar requer consentimento do usuário e do SO. */
export function setEmotionReminderSettings(userId: string, next: EmotionReminderSettings) {
  return exclusive(async () => {
    if (!supported()) throw new Error("Este lembrete está disponível no aplicativo mobile.");
    if (!isValid(next)) throw new Error("Escolha um horário válido.");
    if (next.enabled) {
      await ensureChannel();
      let permission = await Notifications.getPermissionsAsync();
      if (!permission.granted) permission = await Notifications.requestPermissionsAsync();
      if (!permission.granted) {
        throw new Error("Autorize as notificações nas configurações do dispositivo.");
      }
    }
    await rescheduleFor(userId, next);
    await writeDeviceSecret(keyFor(userId), JSON.stringify(next));
  });
}

/** Após criar um registro, remove apenas o lembrete pendente do dia de hoje. */
export function markEmotionRecordedToday(userId: string) {
  return exclusive(async () => {
    const today = dayKey(new Date());
    await writeDeviceSecret(recordedKey(userId), today);
    if (!supported()) return;
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(scheduled.filter((item) =>
      item.content.data?.[REMINDER_MARKER] === true && item.content.data?.day === today,
    ).map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier)));
  });
}
