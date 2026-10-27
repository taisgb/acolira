import { describe, expect, it } from "vitest";
import { groupByTool, partitionToolSessions, type PatientToolHistorySession } from "../../src/lib/patient-tool-history";

const sample = (overrides: Partial<PatientToolHistorySession> = {}): PatientToolHistorySession => ({
  id: "00000000-0000-7000-8000-000000000001",
  toolVersionId: "00000000-0000-7000-8000-000000000002",
  toolCode: "SG-001",
  toolName: "Pausa consciente",
  toolVersion: "1.0",
  status: "IN_PROGRESS",
  startedAt: "2026-10-16T10:00:00.000Z",
  assignmentId: null,
  completedAt: null,
  hasSavedContent: false,
  ...overrides,
});

describe("histórico do paciente por origem e ferramenta", () => {
  it("não apresenta execuções autoguiadas como atividades indicadas", () => {
    const self = sample();
    const assigned = sample({ id: "00000000-0000-7000-8000-000000000003", assignmentId: "00000000-0000-7000-8000-000000000004" });
    const result = partitionToolSessions([self, assigned]);
    expect(result.selfProgress.map((item) => item.id)).toEqual([self.id]);
    expect(result.indicatedProgress.map((item) => item.id)).toEqual([assigned.id]);
  });

  it("mantém a conclusão independente da origem e identifica respostas salvas", () => {
    const one = sample({ status: "COMPLETED", completedAt: "2026-10-16T11:00:00.000Z", hasSavedContent: true });
    const two = sample({ id: "00000000-0000-7000-8000-000000000005", status: "COMPLETED", assignmentId: "00000000-0000-7000-8000-000000000004", completedAt: "2026-10-15T11:00:00.000Z" });
    const result = partitionToolSessions([one, two]);
    expect(result.completed).toHaveLength(2);
    const groups = groupByTool(result.completed);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.items.map((item) => item.id)).toEqual([one.id, two.id]);
    expect(groups[0]?.items.some((item) => item.hasSavedContent)).toBe(true);
  });

  it("não confunde encerramento sem conclusão com atividade concluída", () => {
    const ended = sample({ status: "ABANDONED" });
    const result = partitionToolSessions([ended]);
    expect(result.completed).toHaveLength(0);
    expect(result.abandoned.map((item) => item.id)).toEqual([ended.id]);
  });

  it("ordena pelo horário de conclusão e não apaga execuções antigas", () => {
    const older = sample({ id: "00000000-0000-7000-8000-000000000006", status: "COMPLETED", startedAt: "2026-10-16T09:00:00.000Z", completedAt: "2026-10-16T12:00:00.000Z" });
    const newerStart = sample({ id: "00000000-0000-7000-8000-000000000007", status: "COMPLETED", startedAt: "2026-10-16T10:00:00.000Z", completedAt: "2026-10-16T11:00:00.000Z" });
    expect(groupByTool([newerStart, older])[0]?.items.map((item) => item.id)).toEqual([older.id, newerStart.id]);
  });
});
