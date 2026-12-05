import { describe, expect, it } from "vitest";
import { audioRetentionNotice } from "@/features/patient/session-notes/model/audio-retention";

const day = 86_400_000;
const now = Date.parse("2026-12-05T12:00:00Z");
const at = (days: number) => new Date(now + days * day).toISOString();

describe("audioRetentionNotice", () => {
  it("não mostra aviso sem data de expiração", () => {
    expect(audioRetentionNotice(null, now)).toBeNull();
    expect(audioRetentionNotice(undefined, now)).toBeNull();
  });
  it("informa os dias restantes sem alerta até 8 dias", () => {
    expect(audioRetentionNotice(at(30), now)).toEqual({ text: "Expira em 30 dias", soon: false });
    expect(audioRetentionNotice(at(8), now)).toEqual({ text: "Expira em 8 dias", soon: false });
  });
  it("destaca nos últimos 7 dias", () => {
    expect(audioRetentionNotice(at(7), now)).toEqual({ text: "Expira em 7 dias", soon: true });
    expect(audioRetentionNotice(at(2), now)).toEqual({ text: "Expira em 2 dias", soon: true });
    expect(audioRetentionNotice(at(1), now)).toEqual({ text: "Expira amanhã", soon: true });
    expect(audioRetentionNotice(at(0.2), now)).toEqual({ text: "Expira amanhã", soon: true });
  });
  it("expira hoje quando o prazo já passou", () => {
    expect(audioRetentionNotice(at(-0.1), now)).toEqual({ text: "Expira hoje", soon: true });
  });
});
