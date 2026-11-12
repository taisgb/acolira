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
  const outputRate = 16000;
  const length = Math.min(Math.floor(channels[0].length * outputRate / sampleRate), outputRate * 60),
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
  view.setUint32(24, outputRate, true);
  view.setUint32(28, outputRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, length * 2, true);
  for (let i = 0; i < length; i++) {
    let sample = 0;
    const sourceIndex = i * sampleRate / outputRate;
    const left = Math.floor(sourceIndex), right = Math.min(channels[0].length - 1, left + 1);
    const fraction = sourceIndex - left;
    for (const channel of channels) sample += (channel[left] || 0) * (1 - fraction) + (channel[right] || 0) * fraction;
    sample = Math.max(-1, Math.min(1, sample / channels.length));
    view.setInt16(
      44 + i * 2,
      Math.round(sample * (sample < 0 ? 32768 : 32767)),
      true,
    );
  }
  return buffer;
}
