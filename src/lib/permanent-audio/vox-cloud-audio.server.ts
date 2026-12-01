import { Mp3Encoder } from "@breezystack/lamejs";
import { newDecoder } from "js-mp3";
import { inspectMp3, pcm16Wav } from "./codec.server";

export function decodeVoxAudio(bytes: Uint8Array) {
  if (bytes[0] === 82 && bytes[1] === 73) return pcm16Wav(bytes);
  const metadata = inspectMp3(bytes);
  if (metadata.duration > 180) throw Error("VoxCPM2 returned an unexpectedly long part.");
  const decoder = newDecoder(new Uint8Array(bytes).buffer);
  if (!decoder || decoder.frameStarts.length !== metadata.frames)
    throw Error("VoxCPM2 returned an incomplete or unsupported MP3.");
  const samplesPerFrame = 1152;
  const pcm = new Int16Array(metadata.frames * samplesPerFrame);
  for (let frame = 0; frame < metadata.frames; frame++) {
    // Release each frame's PCM before decoding the next to avoid the decoder
    // copying the entire accumulated waveform for every frame.
    if (frame && decoder.readFrame().err)
      throw Error("VoxCPM2 returned an incomplete or unsupported MP3.");
    const frameBytes = decoder.buf?.byteLength;
    if (!decoder.buf || (frameBytes !== samplesPerFrame * 2 && frameBytes !== samplesPerFrame * 4))
      throw Error("VoxCPM2 returned an unsupported MP3 frame.");
    const input = new DataView(decoder.buf);
    const channels = frameBytes / (samplesPerFrame * 2);
    for (let i = 0; i < samplesPerFrame; i++) {
      const left = input.getInt16(i * channels * 2, true);
      const right = channels === 2 ? input.getInt16(i * 4 + 2, true) : left;
      pcm[frame * samplesPerFrame + i] = Math.round((left + right) / 2);
    }
    decoder.buf = null;
  }
  if (!pcm.some((sample) => Math.abs(sample) > 32)) throw Error("VoxCPM2 returned silent audio.");
  return { pcm, rate: decoder.sampleRate, duration: pcm.length / decoder.sampleRate };
}

// Align overlapping waveform windows around the expected hop before blending.
// Duration changes without resampling pitch or cutting words at chunk boundaries.
export function pitchPreservingSpeed(input: Int16Array, rate: number, speed: number) {
  const frame = Math.round(rate * 0.032);
  const overlap = Math.round(rate * 0.012);
  const hop = frame - overlap;
  const search = Math.round(rate * 0.008);
  if (speed === 1 || input.length < frame * 2) return input;
  const output = new Int16Array(Math.round(input.length / speed));
  output.set(input.subarray(0, frame));
  for (let at = hop; at < output.length; at += hop) {
    const expected = Math.min(input.length - frame, Math.round(at * speed));
    let selected = expected;
    let best = -Infinity;
    for (
      let candidate = Math.max(0, expected - search);
      candidate <= Math.min(input.length - frame, expected + search);
      candidate += 4
    ) {
      let product = 0,
        source = 1,
        target = 1;
      for (let i = 0; i < overlap && at + i < output.length; i += 4) {
        const a = output[at + i],
          b = input[candidate + i];
        product += a * b;
        source += a * a;
        target += b * b;
      }
      const score = product / Math.sqrt(source * target) - Math.abs(candidate - expected) * 0.00005;
      if (score > best) {
        best = score;
        selected = candidate;
      }
    }
    for (let i = 0; i < frame && at + i < output.length; i++) {
      const blend = Math.min(1, i / overlap);
      output[at + i] = Math.round(output[at + i] * (1 - blend) + input[selected + i] * blend);
    }
  }
  return output;
}

export function encodeVoxAudio(
  parts: { samples: Int16Array; sentenceEnd: boolean }[],
  rate: number,
  pauseMs: number,
) {
  const encoder = new Mp3Encoder(1, rate, 96);
  const blocks: Uint8Array[] = [];
  const append = (input: Int16Array) => {
    for (let i = 0; i < input.length; i += 1152)
      blocks.push(new Uint8Array(encoder.encodeBuffer(input.subarray(i, i + 1152))));
  };
  const silence = (ms: number) => append(new Int16Array(Math.round((rate * ms) / 1000)));

  for (const [index, { samples, sentenceEnd }] of parts.entries()) {
    const window = Math.round(rate / 100);
    let last = 0,
      quietStart = -1;
    for (let i = 0; i < samples.length; i += window) {
      const quiet = samples.subarray(i, i + window).every((sample) => Math.abs(sample) < 40);
      if (quiet && quietStart < 0) quietStart = i;
      if (!quiet && quietStart >= 0) {
        const elapsed = ((i - quietStart) / rate) * 1000;
        if (quietStart > 0 && elapsed >= 250 && elapsed < pauseMs) {
          append(samples.subarray(last, i));
          silence(pauseMs - elapsed);
          last = i;
        }
        quietStart = -1;
      }
    }
    append(samples.subarray(last));
    if (index + 1 < parts.length && sentenceEnd) {
      const trailingMs = quietStart < 0 ? 0 : ((samples.length - quietStart) / rate) * 1000;
      silence(Math.max(0, pauseMs - trailingMs));
    }
  }
  blocks.push(new Uint8Array(encoder.flush()));
  const output = new Uint8Array(blocks.reduce((sum, block) => sum + block.length, 0));
  let offset = 0;
  for (const block of blocks) {
    output.set(block, offset);
    offset += block.length;
  }
  inspectMp3(output);
  return output;
}
