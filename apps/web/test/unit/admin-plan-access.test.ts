import { describe, expect, it } from "vitest";
import { ApiError } from "../../src/lib/api";
import {
  buildGrantRequest, buildReason, grantablePlans, isLimitReduction, justificationError, limitError, planAccessErrorMessage, toLocalInput,
} from "../../src/features/admin/plan-access/model/plan-access";

const now = new Date("2026-11-13T12:00:00.000Z");
const day = 86_400_000;
const base = { planId: "0199ac11-1000-7000-8000-0000000000aa", reasonCode: "COURTESY" as const, justification: "Cortesia aprovada pela direcao", startsAt: null, endsAt: null };
const local = (ms: number) => toLocalInput(new Date(ms));

describe("justification", () => {
  it("is required and limited to 10-300 characters after trim", () => {
    expect(justificationError("")).toMatch(/Informe/);
    expect(justificationError("   curto   ")).toMatch(/ao menos 10/);
    expect(justificationError("x".repeat(301))).toMatch(/no máximo 300/);
    expect(justificationError("x".repeat(10))).toBeNull();
    expect(justificationError("x".repeat(300))).toBeNull();
  });
  it("rejects e-mail, long numbers and CPF like the backend", () => {
    expect(justificationError("falar com ana@exemplo.com hoje")).toMatch(/e-mail/);
    expect(justificationError("telefone 11999998888 ok")).toMatch(/telefone/);
    expect(justificationError("cpf 123.456.789-09 ok")).toMatch(/documento/);
  });
});

describe("buildGrantRequest", () => {
  it("omits start/end when defaults are kept (backend applies now and +30 days)", () => {
    const r = buildGrantRequest(base, now);
    expect(r).toEqual({ ok: true, body: { planId: base.planId, reasonCode: "COURTESY", justification: "Cortesia aprovada pela direcao" } });
  });
  it("accepts exactly 90 days and rejects 91", () => {
    const start = now.getTime();
    expect(buildGrantRequest({ ...base, startsAt: local(start), endsAt: local(start + 90 * day) }, new Date(start)).ok).toBe(true);
    const bad = buildGrantRequest({ ...base, startsAt: local(start), endsAt: local(start + 91 * day) }, new Date(start));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.endsAt).toMatch(/90 dias/);
  });
  it("validates end after start, start window, plan and reason", () => {
    const start = now.getTime();
    const r = buildGrantRequest({ ...base, planId: "", reasonCode: "", justification: "curta", startsAt: local(start - 2 * 3600_000), endsAt: local(start - 3 * 3600_000) }, now);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.planId).toBeDefined();
      expect(r.errors.reasonCode).toBeDefined();
      expect(r.errors.justification).toBeDefined();
      expect(r.errors.startsAt).toMatch(/passado/);
    }
    const far = buildGrantRequest({ ...base, startsAt: local(start + 31 * day) }, now);
    expect(far.ok).toBe(false);
    const inverted = buildGrantRequest({ ...base, startsAt: local(start + day), endsAt: local(start + day) }, now);
    expect(inverted.ok).toBe(false);
    if (!inverted.ok) expect(inverted.errors.endsAt).toMatch(/depois do início/);
  });
  it("sends ISO timestamps and trims the justification when dates are chosen", () => {
    const start = now.getTime() + day;
    const r = buildGrantRequest({ ...base, justification: "  Cortesia aprovada pela direcao  ", startsAt: local(start), endsAt: local(start + 10 * day) }, now);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.body.justification).toBe("Cortesia aprovada pela direcao");
      expect(new Date(r.body.endsAt!).getTime() - new Date(r.body.startsAt!).getTime()).toBe(10 * day);
    }
  });
});

describe("patient limit", () => {
  it("accepts integers from 1 to 1000", () => {
    for (const v of ["", "0", "1001", "2.5", "-3", "abc"]) expect(limitError(v), v).not.toBeNull();
    for (const v of ["1", "4", "1000"]) expect(limitError(v), v).toBeNull();
  });
  it("detects reductions against the effective limit", () => {
    expect(isLimitReduction(3, 4)).toBe(true);
    expect(isLimitReduction(4, 4)).toBe(false);
    expect(isLimitReduction(5, 4)).toBe(false);
    expect(isLimitReduction(3, null)).toBe(false);
  });
});

it("offers only active paid plans for grants", () => {
  const plan = (kind: "PAID" | "GUEST" | "BETA" | "TRIAL", active: boolean, code: string) => ({ id: code, code, name: code, kind, active, patient_limit: 10 });
  expect(grantablePlans([plan("PAID", true, "A"), plan("PAID", false, "B"), plan("GUEST", true, "C"), plan("BETA", true, "D"), plan("TRIAL", true, "E")]).map((p) => p.code)).toEqual(["A"]);
});
it("builds a reason only when valid", () => {
  expect(buildReason({ reasonCode: "", justification: "Justificativa valida" })).toBeNull();
  expect(buildReason({ reasonCode: "SUPPORT", justification: "curta" })).toBeNull();
  expect(buildReason({ reasonCode: "SUPPORT", justification: " Justificativa valida " })).toEqual({ reasonCode: "SUPPORT", justification: "Justificativa valida" });
});
it("maps backend failures to clear messages", () => {
  expect(planAccessErrorMessage(new ApiError("PLAN_GRANTS_REQUIRED", 403))).toMatch(/permissão de gestão de planos/);
  expect(planAccessErrorMessage(new ApiError("GRANT_OVERLAP", 409))).toMatch(/sobrepõe/);
  expect(planAccessErrorMessage(new ApiError("VALIDATION_ERROR", 400))).toMatch(/90 dias/);
  expect(planAccessErrorMessage(new ApiError("ACCESS_DENIED", 403))).toMatch(/Acesso negado/);
  expect(planAccessErrorMessage(new ApiError("PLAN_NOT_GRANTABLE", 422))).toMatch(/plano pago/);
});
