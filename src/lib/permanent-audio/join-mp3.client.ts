import { Mp3Encoder } from "@breezystack/lamejs";
import { inspectMp3 } from "./inspect-mp3";
import { MAX_MP3_UPLOAD_BYTES } from "./types";

// Match the lesson narration format. Web Audio decodes each file independently,
// so its headers, encoder padding, and sample rate do not affect the next part.
export async function joinMp3Parts(files: readonly File[]) {
  const sampleRate = 24000;
  const bitrate = 96;
  const decoder = new OfflineAudioContext(1, 1, sampleRate);
  const encoder = new Mp3Encoder(1, sampleRate, bitrate);
  const pcm = new Int16Array(1152);
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let bytes = 0;
  let duration = 0;

  const append = (chunk: Uint8Array) => {
    bytes += chunk.length;
    if (bytes > MAX_MP3_UPLOAD_BYTES) throw Error("The combined MP3 exceeds 8 MB.");
    if (chunk.length) chunks.push(new Uint8Array(chunk));
  };

  for (const [index, file] of files.entries()) {
    const partError = `Could not read MP3 part ${index + 1}. Replace that file and try again.`;
    const data = await file.arrayBuffer();
    try {
      duration += inspectMp3(new Uint8Array(data)).duration;
    } catch {
      throw Error(partError);
    }
    if (duration * ((bitrate * 1000) / 8) > MAX_MP3_UPLOAD_BYTES)
      throw Error("The combined MP3 exceeds 8 MB.");

    const audio = await decoder.decodeAudioData(data).catch(() => {
      throw Error(partError);
    });
    const left = audio.getChannelData(0);
    const right = audio.numberOfChannels > 1 ? audio.getChannelData(1) : left;
    for (let offset = 0; offset < audio.length; offset += pcm.length) {
      const length = Math.min(pcm.length, audio.length - offset);
      for (let i = 0; i < length; i++) {
        const sample = (left[offset + i] + right[offset + i]) / 2;
        pcm[i] = Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
      }
      append(encoder.encodeBuffer(pcm.subarray(0, length)));
    }
  }

  append(encoder.flush());
  return new Blob(chunks, { type: "audio/mpeg" });
}
