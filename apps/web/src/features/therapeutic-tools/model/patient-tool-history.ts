import type { ToolSessionSummary } from "@/lib/types";

export type PatientToolHistorySession = ToolSessionSummary & {
  assignmentId: string | null;
  completedAt: string | null;
  hasSavedContent: boolean;
};

export type ToolHistoryGroup = { key: string; name: string; items: PatientToolHistorySession[] };

/** Histórico visual: jamais apaga, funde ou reclassifica sessões persistidas. */
export function partitionToolSessions(items: PatientToolHistorySession[]) {
  return {
    selfProgress: items.filter((item) => item.status === "IN_PROGRESS" && item.assignmentId === null),
    indicatedProgress: items.filter((item) => item.status === "IN_PROGRESS" && item.assignmentId !== null),
    completed: items.filter((item) => item.status === "COMPLETED"),
    abandoned: items.filter((item) => item.status === "ABANDONED"),
  };
}

function recency(item: PatientToolHistorySession): number {
  return new Date(item.status === "COMPLETED" ? item.completedAt ?? item.startedAt : item.startedAt).getTime();
}

export function groupByTool(items: PatientToolHistorySession[]): ToolHistoryGroup[] {
  const groups = new Map<string, ToolHistoryGroup>();
  for (const item of items) {
    const key = item.toolCode || item.toolVersionId;
    const current = groups.get(key);
    if (current) current.items.push(item);
    else groups.set(key, { key, name: item.toolName || "Atividade", items: [item] });
  }
  const newestFirst = (a: PatientToolHistorySession, b: PatientToolHistorySession) =>
    recency(b) - recency(a) || b.id.localeCompare(a.id);
  return [...groups.values()]
    .map((group) => ({ ...group, items: [...group.items].sort(newestFirst) }))
    .sort((a, b) => newestFirst(a.items[0], b.items[0]));
}
