// Mono PCM16 accepted by the API. Duration is capped on decoded samples, not UI time.
export function encodeWav(
  channels: Float32Array[],
  sampleRate: number,
): ArrayBuffer {
  if (
    !channels.length ||
    !channels[0].length ||
    !Number.isInteger(sampleRate) ||
    sampleRate < 8000 ||
    sampleRate > 96000
  )
    throw Error("Formato de áudio não suportado.");
  const length = Math.min(channels[0].length, sampleRate * 60),
    buffer = new ArrayBuffer(44 + length * 2),
    view = new DataView(buffer);
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++)
      view.setUint8(offset + i, value.charCodeAt(i));
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, length * 2, true);
  for (let i = 0; i < length; i++) {
    let sample = 0;
    for (const channel of channels) sample += channel[i] || 0;
    sample = Math.max(-1, Math.min(1, sample / channels.length));
    view.setInt16(
      44 + i * 2,
      Math.round(sample * (sample < 0 ? 32768 : 32767)),
      true,
    );
  }
  return buffer;
}
