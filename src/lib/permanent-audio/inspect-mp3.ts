import { MAX_MP3_UPLOAD_BYTES } from "./types";

/** Inspect complete Layer III frames, not a renamed WAV or a single sync byte. */
export function inspectMp3(bytes: Uint8Array) {
  let offset = 0,
    frames = 0,
    duration = 0;
  if (bytes.length < 100 || bytes.length > MAX_MP3_UPLOAD_BYTES) throw Error("Invalid MP3 size");
  if (String.fromCharCode(...bytes.subarray(0, 3)) === "ID3") {
    if (bytes.subarray(6, 10).some((x) => x > 127)) throw Error("Invalid ID3 header");
    offset =
      10 +
      ((bytes[6] << 21) | (bytes[7] << 14) | (bytes[8] << 7) | bytes[9]) +
      (bytes[5] & 16 ? 10 : 0);
  }
  while (offset < bytes.length) {
    // External encoders may append a fixed-length ID3v1 metadata block.
    if (
      bytes.length - offset === 128 &&
      bytes[offset] === 84 &&
      bytes[offset + 1] === 65 &&
      bytes[offset + 2] === 71
    )
      break;
    if (offset + 4 > bytes.length || bytes[offset] !== 255 || (bytes[offset + 1] & 224) !== 224)
      throw Error("Malformed MP3 frame");
    const version = (bytes[offset + 1] >> 3) & 3,
      layer = (bytes[offset + 1] >> 1) & 3,
      index = (bytes[offset + 2] >> 4) & 15,
      sample = (bytes[offset + 2] >> 2) & 3,
      pad = (bytes[offset + 2] >> 1) & 1;
    if (version === 1 || layer !== 1 || index === 0 || index === 15 || sample === 3)
      throw Error("Unsupported MP3 frame");
    const rates =
      version === 3
        ? [44100, 48000, 32000]
        : version === 2
          ? [22050, 24000, 16000]
          : [11025, 12000, 8000];
    const bitrates =
      version === 3
        ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
        : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
    const size =
      Math.floor(((version === 3 ? 144000 : 72000) * bitrates[index]) / rates[sample]) + pad;
    if (offset + size > bytes.length) throw Error("Truncated MP3 frame");
    duration += (version === 3 ? 1152 : 576) / rates[sample];
    frames++;
    offset += size;
  }
  if (frames < 2 || !Number.isFinite(duration)) throw Error("Empty MP3");
  return { duration, frames, bytes: bytes.length };
}
