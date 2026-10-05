export const VOICE_NOTE_SAMPLE_RATE = 16_000;
export const VOICE_NOTE_MAX_SECONDS = 60;

export function resampleMono(input: Float32Array, inputRate: number, outputRate = VOICE_NOTE_SAMPLE_RATE) {
  if (inputRate === outputRate) return input;
  const outputLength = Math.max(1, Math.round(input.length * outputRate / inputRate));
  const output = new Float32Array(outputLength);
  const ratio = inputRate / outputRate;
  for (let i = 0; i < outputLength; i += 1) {
    const position = i * ratio;
    const left = Math.floor(position);
    const right = Math.min(input.length - 1, left + 1);
    const fraction = position - left;
    const a = input[left] ?? 0;
    const b = input[right] ?? a;
    output[i] = a + (b - a) * fraction;
  }
  return output;
}

export function floatToPcm16(input: Float32Array, limit = input.length) {
  const output = new Int16Array(Math.min(limit, input.length));
  for (let i = 0; i < output.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, input[i] ?? 0));
    output[i] = sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff);
  }
  return output;
}

export function encodePcm16Wav(chunks: Int16Array[], totalSamples: number, sampleRate = VOICE_NOTE_SAMPLE_RATE): ArrayBuffer {
  const safeSamples = Math.min(totalSamples, sampleRate * VOICE_NOTE_MAX_SECONDS);
  const bytes = 44 + safeSamples * 2;
  const buffer = new ArrayBuffer(bytes);
  const view = new DataView(buffer);
  const writeAscii = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
  };
  writeAscii(0, "RIFF");
  view.setUint32(4, bytes - 8, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, safeSamples * 2, true);
  let offset = 44;
  let written = 0;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length && written < safeSamples; i += 1, written += 1) {
      view.setInt16(offset, chunk[i] ?? 0, true);
      offset += 2;
    }
    if (written >= safeSamples) break;
  }
  return buffer;
}
