import { expect, it } from "vitest";
import { encodeWav } from "../../src/lib/wav";
it("writes mono PCM16 and clips amplitude without overflow", () => {
  const v = new DataView(encodeWav([Float32Array.from([-2, 0, 2])], 8000));
  expect(v.getUint16(20, true)).toBe(1);
  expect(v.getUint16(22, true)).toBe(1);
  expect(v.getUint16(34, true)).toBe(16);
  expect(v.getInt16(44, true)).toBe(-32768);
  expect(v.getInt16(48, true)).toBe(32767);
});
it("caps decoded duration at sixty seconds independently of timer throttling", () => {
  const v = new DataView(encodeWav([new Float32Array(8000 * 61)], 8000));
  expect(v.getUint32(40, true) / 2 / 8000).toBe(60);
});
