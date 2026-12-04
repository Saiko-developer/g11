import { VoxCloudError } from "./vox-cloud-api.server";
import { decodeVoxAudio, pitchPreservingSpeed } from "./vox-cloud-audio.server";
import type { VoxMasterProfile } from "./vox-cloud-profile.server";

const graphemes = new Intl.Segmenter("my", { granularity: "grapheme" });
const myanmar =
  /[\u1000-\u102a\u103f\u1050-\u1055\u105a-\u105d\u1061\u1065-\u1066\u106e-\u1070\u1075-\u1081\u108e]/u;
const nonMyanmarWord = /[\p{Script=Latin}\p{Nd}]+(?:['’][\p{Script=Latin}]+)*/gu;
const dbfs = (ratio: number) => 20 * Math.log10(Math.max(ratio, 0.000001));
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length ? (sorted[mid] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2 : null;
};

export function measureVoxVoice(samples: Int16Array, rate: number) {
  const energies: number[] = [];
  let peak = 0;
  const size = Math.round(rate / 50);
  for (let start = 0; start < samples.length; start += size) {
    let power = 0;
    const end = Math.min(samples.length, start + size);
    for (let i = start; i < end; i++) {
      const value = samples[i];
      peak = Math.max(peak, Math.abs(value));
      power += value * value;
    }
    energies.push(Math.sqrt(power / (end - start)));
  }
  const gate = Math.max(90, energies.reduce((max, rms) => Math.max(max, rms), 0) * 0.04);
  const active = energies.filter((rms) => rms >= gate);
  const rms = Math.sqrt(
    active.reduce((sum, value) => sum + value * value, 0) / (active.length || 1),
  );
  const stride = Math.max(1, Math.round(rate / 4000));
  const frameSize = Math.round((rate / stride) * 0.045);
  const minLag = Math.ceil(rate / stride / 320);
  const maxLag = Math.floor(rate / stride / 65);
  const pitches: number[] = [];
  const shapes: number[] = [];
  for (let at = 0; at + frameSize * stride < samples.length; at += Math.round(rate * 0.2)) {
    if ((energies[Math.floor(at / size)] ?? 0) < gate) continue;
    const frame = Array.from({ length: frameSize }, (_, i) => samples[at + i * stride]);
    const mean = frame.reduce((sum, value) => sum + value, 0) / frameSize;
    for (let i = 0; i < frame.length; i++) frame[i] -= mean;
    const correlations = [0];
    for (let lag = minLag; lag <= maxLag; lag++) {
      let dot = 0,
        left = 1,
        right = 1;
      for (let i = lag; i < frame.length; i++) {
        const a = frame[i],
          b = frame[i - lag];
        dot += a * b;
        left += a * a;
        right += b * b;
      }
      correlations.push(dot / Math.sqrt(left * right));
    }
    const best = Math.max(...correlations);
    const index = correlations.findIndex(
      (value, i) =>
        i > 0 &&
        value >= Math.max(0.65, best * 0.88) &&
        value >= correlations[i - 1] &&
        value >= (correlations[i + 1] ?? 0),
    );
    if (index <= 0) continue;
    pitches.push(rate / stride / (minLag + index - 1));
    let slope = 0,
      power = 1;
    for (let i = 1; i < frame.length; i++) {
      slope += (frame[i] - frame[i - 1]) ** 2;
      power += frame[i] ** 2;
    }
    shapes.push(Math.sqrt(slope / power));
  }
  return {
    duration: samples.length / rate,
    activeSeconds: (active.length * size) / rate,
    activeDbfs: dbfs(rms / 32768),
    peakDbfs: dbfs(peak / 32768),
    medianPitchHz: pitches.length >= 5 ? median(pitches) : null,
    spectralSlope: shapes.length >= 5 ? median(shapes) : null,
  };
}

type VoiceMetrics = ReturnType<typeof measureVoxVoice>;
type VoicePace = Pick<VoxMasterProfile, "burmesePace" | "englishPace" | "speed">;

function expectedSpeechSeconds(text: string, profile: VoicePace) {
  let burmese = 0;
  for (const { segment } of graphemes.segment(text)) {
    if (myanmar.test(segment)) burmese++;
  }
  const english = [...text.matchAll(nonMyanmarWord)].length;
  return burmese / profile.burmesePace + english / profile.englishPace;
}

export function voxVoiceFlags(metrics: VoiceMetrics, reference: VoiceMetrics, expected: number) {
  const flags: string[] = [];
  const ratio = expected > 0 ? metrics.activeSeconds / expected : 1;
  if (expected >= 2 && (ratio < 0.64 || ratio > 1.56)) flags.push("speaking-rate");
  if (metrics.activeDbfs < -33 || metrics.activeDbfs > -10) flags.push("loudness");
  if (metrics.peakDbfs > -0.5) flags.push("peak");
  const pitchShift =
    metrics.medianPitchHz && reference.medianPitchHz
      ? Math.abs(Math.log2(metrics.medianPitchHz / reference.medianPitchHz))
      : 0;
  const shapeShift =
    metrics.spectralSlope && reference.spectralSlope
      ? Math.abs(Math.log2(metrics.spectralSlope / reference.spectralSlope))
      : 0;
  if (pitchShift > 0.55) flags.push("pitch");
  // This is a review signal for acoustic drift, not speaker identification.
  if (pitchShift > 0.4 && shapeShift > 0.65) flags.push("possible-speaker-drift");
  return flags;
}

export class VoxVoiceQualityError extends VoxCloudError {
  constructor() {
    super("VoxCPM2 returned too little audible speech for this clip.", true);
  }
}
export function requireAudibleVox(samples: Int16Array, rate: number) {
  let audible = 0;
  for (let i = 0; i < samples.length; i += 4) {
    if (Math.abs(samples[i]) > 100) audible++;
  }
  if ((audible * 4) / rate < 0.075) throw new VoxVoiceQualityError();
}

export function decodeNewVoxPart(bytes: Uint8Array) {
  try {
    const audio = decodeVoxAudio(bytes);
    requireAudibleVox(audio.pcm, audio.rate);
    return audio;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Silent WAV")) {
      throw new VoxVoiceQualityError();
    }
    throw error;
  }
}

export function masterVoxPart(
  samples: Int16Array,
  rate: number,
  text: string,
  profile: VoicePace,
  reference: VoiceMetrics,
) {
  const raw = measureVoxVoice(samples, rate);
  const expected = expectedSpeechSeconds(text, profile);
  const flags = voxVoiceFlags(raw, reference, expected);
  const correction =
    raw.activeSeconds >= 1.75 && expected >= 1.75
      ? Math.min(1.1, Math.max(0.9, raw.activeSeconds / expected))
      : 1;
  const speed = Math.min(1.2, Math.max(0.8, profile.speed * correction));
  const adjusted = pitchPreservingSpeed(samples, rate, Math.abs(speed - 1) < 0.035 ? 1 : speed);
  // Gated RMS in dBFS with one constant gain. Leave 3 dB of peak headroom for MP3 encoding.
  const gainDb = Math.min(12, -20 - raw.activeDbfs, -3 - raw.peakDbfs);
  const gain = 10 ** (gainDb / 20);
  return {
    samples: Int16Array.from(adjusted, (sample) => Math.round(sample * gain)),
    raw,
    flags,
    targetActiveSeconds: expected / profile.speed,
  };
}
