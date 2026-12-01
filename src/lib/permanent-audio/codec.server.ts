import { Mp3Encoder } from "@breezystack/lamejs";
import { inspectMp3 } from "./inspect-mp3";
export { inspectMp3 } from "./inspect-mp3";
export function pcm16Wav(bytes: Uint8Array) {
  if (bytes.length < 44 || bytes.length > 32 * 1024 * 1024) throw Error("Invalid WAV size");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (i: number) => String.fromCharCode(...bytes.subarray(i, i + 4));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw Error("Expected real RIFF/WAVE audio");
  let channels = 0,
    rate = 0,
    bits = 0,
    format = 0,
    data: Uint8Array | undefined;
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const size = view.getUint32(offset + 4, true),
      end = offset + 8 + size;
    if (end > bytes.length) throw Error("Truncated WAV chunk");
    if (tag(offset) === "fmt ") {
      if (size < 16) throw Error("Invalid WAV format");
      format = view.getUint16(offset + 8, true);
      channels = view.getUint16(offset + 10, true);
      rate = view.getUint32(offset + 12, true);
      bits = view.getUint16(offset + 22, true);
    }
    if (tag(offset) === "data") data = bytes.subarray(offset + 8, end);
    offset = end + (size % 2);
  }
  if (
    format !== 1 ||
    bits !== 16 ||
    ![1, 2].includes(channels) ||
    ![16000, 22050, 24000, 32000, 44100, 48000].includes(rate) ||
    !data?.length ||
    data.length % (channels * 2)
  )
    throw Error("Only complete PCM16 mono/stereo WAV is supported");
  const input = new DataView(data.buffer, data.byteOffset, data.byteLength),
    pcm = new Int16Array(data.length / (2 * channels));
  for (let i = 0; i < pcm.length; i++)
    pcm[i] =
      channels === 1
        ? input.getInt16(i * 2, true)
        : Math.round((input.getInt16(i * 4, true) + input.getInt16(i * 4 + 2, true)) / 2);
  if (!pcm.some((sample) => Math.abs(sample) > 1))
    throw Error("Silent WAV cannot be published as teaching narration");
  return { pcm, rate, duration: pcm.length / rate };
}
export function wavToMp3(bytes: Uint8Array) {
  const source = pcm16Wav(bytes),
    encoder = new Mp3Encoder(1, source.rate, 64),
    parts: Uint8Array[] = [];
  for (let i = 0; i < source.pcm.length; i += 1152)
    parts.push(new Uint8Array(encoder.encodeBuffer(source.pcm.subarray(i, i + 1152))));
  parts.push(new Uint8Array(encoder.flush()));
  const output = new Uint8Array(parts.reduce((n, b) => n + b.length, 0));
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  const result = inspectMp3(output);
  if (Math.abs(result.duration - source.duration) > 0.3) throw Error("MP3 duration mismatch");
  return { bytes: output, duration: source.duration };
}
