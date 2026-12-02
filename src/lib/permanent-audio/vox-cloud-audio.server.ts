import { Mp3Encoder } from "@breezystack/lamejs";
import jsMp3 from "js-mp3";

const { newDecoder } = jsMp3 as unknown as typeof import("js-mp3");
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

function speechWindows(pcm: Int16Array, rate: number) {
  const size = Math.round(rate / 50);
  const energy: number[] = [];
  for (let start = 0; start + size <= pcm.length; start += size) {
    let sum = 0;
    for (let i = start; i < start + size; i += 4) sum += pcm[i] * pcm[i];
    energy.push(Math.sqrt((sum * 4) / size));
  }
  const peak = energy.reduce((max, rms) => Math.max(max, rms), 0);
  return { size, voiced: energy.map((rms) => rms > Math.max(100, peak * 0.025)) };
}

export function voxVoicedSeconds(pcm: Int16Array, rate: number) {
  const { size, voiced } = speechWindows(pcm, rate);
  return (voiced.filter(Boolean).length * size) / rate;
}

export function voxVoiceAnchor(pcm: Int16Array, rate: number) {
  const { size, voiced } = speechWindows(pcm, rate);
  const first = voiced.indexOf(true);
  if (first < 0) return null;
  const from = Math.max(0, (first - 4) * size);
  const to = Math.min(pcm.length, from + rate * 8);
  const active = voiced.slice(Math.floor(from / size), Math.floor(to / size)).filter(Boolean);
  if (active.length < 80) return null;
  const samples = pcm.subarray(from, to);
  const wav = new Uint8Array(44 + samples.byteLength);
  const header = new DataView(wav.buffer);
  const label = (offset: number, name: string) => {
    for (let i = 0; i < name.length; i++) wav[offset + i] = name.charCodeAt(i);
  };
  label(0, "RIFF");
  header.setUint32(4, wav.length - 8, true);
  label(8, "WAVEfmt ");
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, rate, true);
  header.setUint32(28, rate * 2, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  label(36, "data");
  header.setUint32(40, samples.byteLength, true);
  for (let i = 0; i < samples.length; i++) header.setInt16(44 + i * 2, samples[i], true);
  return wav;
}

export function voxPaceFactors(parts: { text: string; samples: Int16Array }[], rate: number) {
  if (parts.length < 2) return parts.map(() => 1);
  const measured = parts.map(({ text, samples }) => {
    // Compare similar language mixes. Myanmar letters and Latin words have
    // different relationships to speaking time.
    const myanmar = (text.match(/[က-အ]/gu) ?? []).length;
    const latin = (text.match(/[A-Za-z0-9]+/g) ?? []).length;
    const units = myanmar + latin * 2;
    const { size, voiced } = speechWindows(samples, rate);
    const seconds = (voiced.filter(Boolean).length * size) / rate;
    return units >= 12 && seconds >= 1.75 ? { mix: myanmar / units, pace: units / seconds } : null;
  });
  return measured.map((part) => {
    if (!part) return 1;
    const comparable = measured
      .flatMap((other) => (other && Math.abs(other.mix - part.mix) <= 0.2 ? [other.pace] : []))
      .sort((a, b) => a - b);
    if (comparable.length < 2) return 1;
    const mid = Math.floor(comparable.length / 2);
    const median = (comparable[mid] + comparable[Math.floor((comparable.length - 1) / 2)]) / 2;
    const correction = median / part.pace;
    if (Math.abs(correction - 1) < 0.08) return 1;
    return Math.min(1.1, Math.max(0.9, 1 + (correction - 1) * 0.65));
  });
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
  padFinalSentence = false,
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
    if ((index + 1 < parts.length || padFinalSentence) && sentenceEnd) {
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
