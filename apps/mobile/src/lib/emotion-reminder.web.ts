export type EmotionReminderSettings = { enabled: boolean; hour: number; minute: number };
export async function readEmotionReminderSettings(_userId: string): Promise<EmotionReminderSettings> {
  return { enabled: false, hour: 20, minute: 0 };
}
export async function emotionReminderPermissionGranted() { return false; }
export async function syncEmotionReminderForAccount(_userId: string | null) { return; }
export async function setEmotionReminderSettings(_userId: string, _next: EmotionReminderSettings) {
  throw new Error("Os lembretes locais estão disponíveis no aplicativo mobile.");
}
export async function markEmotionRecordedToday(_userId: string) { return; }
