import type { ProfessionalDashboard } from "@/lib/types";

/** These are patient-shared event metadata, never clinical free text or note bodies. */
export type ProfessionalActivity =
  | {
      kind: "NOTE";
      id: string;
      patientId: string;
      name: string;
      when: string;
      type: "TEXT" | "AUDIO";
      noteCount: number;
      emotionCount: number;
    }
  | {
      kind: "EMOTION";
      id: string;
      patientId: string;
      name: string;
      when: string;
      emotion: string;
      noteCount: number;
      emotionCount: number;
    };

export function allRecentActivities(dashboard: ProfessionalDashboard): ProfessionalActivity[] {
  const notes: ProfessionalActivity[] = (dashboard.recentSharedNotes ?? []).map(note => ({
    kind: "NOTE",
    id: note.id,
    patientId: note.patientId,
    name: note.patientName,
    when: note.sharedAt,
    type: note.type,
    noteCount: 1,
    emotionCount: 0,
  }));
  const emotions: ProfessionalActivity[] = dashboard.recent.map(record => ({
    kind: "EMOTION",
    id: record.id,
    patientId: record.patientId,
    name: record.patientName,
    when: record.occurredAt,
    emotion: record.emotionName,
    noteCount: 0,
    emotionCount: 1,
  }));

  return [...notes, ...emotions].filter(item => Number.isFinite(Date.parse(item.when)))
    .sort((a, b) => Date.parse(b.when) - Date.parse(a.when) || a.id.localeCompare(b.id));
}

/**
 * Home: one row per patient, ordered by that patient's newest event.
 * Counts refer only to events returned in the dashboard's limited recent window.
 * The complete chronological list remains available on the updates screen.
 */
export function homeRecentActivities(dashboard: ProfessionalDashboard, limit = 3): ProfessionalActivity[] {
  const grouped = new Map<string, ProfessionalActivity>();
  for (const event of allRecentActivities(dashboard)) {
    const existing = grouped.get(event.patientId);
    if (!existing) {
      grouped.set(event.patientId, { ...event });
    } else {
      existing.noteCount += event.kind === "NOTE" ? 1 : 0;
      existing.emotionCount += event.kind === "EMOTION" ? 1 : 0;
    }
  }
  return [...grouped.values()].slice(0, limit);
}

export function activityDescription(activity: ProfessionalActivity, grouped = false): string {
  if (activity.kind === "NOTE") {
    if (grouped && activity.noteCount > 1) return `Compartilhou ${activity.noteCount} notas para a próxima sessão`;
    return activity.type === "AUDIO"
      ? "Compartilhou um áudio para a próxima sessão"
      : "Compartilhou uma nota para a próxima sessão";
  }
  if (grouped && activity.emotionCount > 1) {
    return `Registrou ${activity.emotionCount} emoções recentemente`;
  }
  return `Registrou a emoção ${activity.emotion}`;
}

export function formatActivityDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Data indisponível";
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const time = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (date.toDateString() === now.toDateString()) return `Hoje, ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `Ontem, ${time}`;
  return `${date.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}, ${time}`;
}
