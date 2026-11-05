
import { expect, it } from "vitest";
import { encodeWav } from "../../src/lib/wav";

it("writes mono PCM16 at 16 kHz and clips amplitude", () => {
  const v = new DataView(
    encodeWav([Float32Array.from([-2, 0, 2])], 8000)
  );

  expect(v.getUint16(20, true)).toBe(1);       // PCM
  expect(v.getUint16(22, true)).toBe(1);       // Mono
  expect(v.getUint32(24, true)).toBe(16000);   // Output rate
  expect(v.getUint16(34, true)).toBe(16);      // PCM16

  expect(v.getInt16(44, true)).toBe(-32768);
  expect(v.getInt16(48, true)).toBe(0);
  expect(v.getInt16(52, true)).toBe(32767);
});

it("caps decoded duration at sixty seconds", () => {
  const v = new DataView(
    encodeWav([new Float32Array(8000 * 61)], 8000)
  );

  const sampleRate = v.getUint32(24, true);
  const blockAlign = v.getUint16(32, true);
  const dataSize = v.getUint32(40, true);

  const duration = dataSize / blockAlign / sampleRate;

  expect(sampleRate).toBe(16000);
  expect(duration).toBe(60);
});
