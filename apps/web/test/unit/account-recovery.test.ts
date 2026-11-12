import { describe, expect, it } from "vitest";
import {
  buildConfirmBody,
  describeRecoveryFailure,
  readRecoveryFragment,
  validateNewPassword,
} from "../../src/features/account-recovery/model/account-recovery";
import { permittedPath, publicPath } from "../../src/lib/gateway";

const token = "A".repeat(43);
describe("recuperação de conta: fragmento", () => {
  it("lê o código só do fragmento e distingue pedido, link inválido e link válido", () => {
    expect(readRecoveryFragment("")).toEqual({ state: "none" });
    expect(readRecoveryFragment("#")).toEqual({ state: "none" });
    expect(readRecoveryFragment("#outro=1")).toEqual({ state: "none" });
    expect(readRecoveryFragment(`#token=${token}`)).toEqual({ state: "token", token });
    expect(readRecoveryFragment("#token=curto")).toEqual({ state: "invalid" });
    expect(readRecoveryFragment("#token=")).toEqual({ state: "invalid" });
    expect(readRecoveryFragment(`#token=${token}x`)).toEqual({ state: "invalid" });
  });
});
describe("recuperação de conta: escolha senha atual x nova", () => {
  const base = { currentPassword: "", newPassword: "", confirmation: "" };
  it("envia exatamente um dos dois campos", () => {
    expect(buildConfirmBody(token, { ...base, mode: "current", currentPassword: "segredo", newPassword: "ignorada-ignorada" }))
      .toEqual({ ok: true, body: { token, currentPassword: "segredo" } });
    expect(buildConfirmBody(token, { ...base, mode: "new", currentPassword: "ignorada", newPassword: "uma-senha-valida-1", confirmation: "uma-senha-valida-1" }))
      .toEqual({ ok: true, body: { token, newPassword: "uma-senha-valida-1" } });
  });
  it("valida localmente como a política de senha (12 a 128) e a confirmação", () => {
    expect(validateNewPassword("x".repeat(11), "x".repeat(11))).toMatch(/12/);
    expect(validateNewPassword("x".repeat(129), "x".repeat(129))).toMatch(/128/);
    expect(validateNewPassword("x".repeat(12), "y".repeat(12))).toMatch(/coincidem/);
    expect(validateNewPassword("x".repeat(12), "x".repeat(12))).toBeNull();
    expect(validateNewPassword("x".repeat(128), "x".repeat(128))).toBeNull();
    expect(buildConfirmBody(token, { ...base, mode: "current" })).toMatchObject({ ok: false });
    expect(buildConfirmBody(token, { ...base, mode: "new", newPassword: "curta", confirmation: "curta" })).toMatchObject({ ok: false });
  });
});
describe("recuperação de conta: respostas da API", () => {
  it("mapeia cada resposta para um estado da tela", () => {
    expect(describeRecoveryFailure({ status: 400, code: "INVALID_ACCOUNT_RECOVERY" })).toBe("invalid");
    expect(describeRecoveryFailure({ status: 400, code: "VALIDATION_ERROR" })).toBe("check-fields");
    expect(describeRecoveryFailure({ status: 429, code: "RATE_LIMITED" })).toBe("rate-limited");
    expect(describeRecoveryFailure({ status: 503, code: "API_UNAVAILABLE" })).toBe("unavailable");
    expect(describeRecoveryFailure({ status: 500, code: "INTERNAL_ERROR" })).toBe("unavailable");
    expect(describeRecoveryFailure(new TypeError("Failed to fetch"))).toBe("offline");
  });
});
describe("recuperação de conta: gateway", () => {
  it.each(["request", "confirm"])("libera apenas o endpoint público exato %s", (action) => {
    const path = `/account-recovery/${action}`;
    expect(permittedPath(path)).toBe(true);
    expect(publicPath(path)).toBe(true);
    expect(permittedPath(`${path}/extra`)).toBe(false);
    expect(publicPath(`${path}/extra`)).toBe(false);
  });
});
