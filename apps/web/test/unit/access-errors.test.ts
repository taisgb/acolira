import { describe, expect, it } from "vitest";
import { ApiError } from "../../src/lib/api";

describe("follow-up access guidance", () => {
  it("distinguishes email verification from an inactive subscription", () => {
    expect(new ApiError("EMAIL_NOT_VERIFIED", 403).message).toContain("Confirme seu e-mail");
    expect(new ApiError("EMAIL_NOT_VERIFIED", 403).message).toContain("todos os planos");
    expect(new ApiError("SUBSCRIPTION_INACTIVE", 403).message).toContain("não está ativo");
    expect(new ApiError("SUBSCRIPTION_INACTIVE", 403).message).not.toContain("Confirme seu e-mail");
    expect(new ApiError("FEATURE_NOT_AVAILABLE", 403).message).toContain("plano atual");
  });
});
