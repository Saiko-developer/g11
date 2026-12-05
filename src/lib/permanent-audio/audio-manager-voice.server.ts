import { pitchPreservingSpeed, voxPaceFactors, voxVoicedSeconds } from "./vox-cloud-audio.server";

const burmeseLetters = new Intl.Segmenter("my", { granularity: "grapheme" });
const englishWords = /[\p{Script=Latin}0-9]+(?:['’][\p{Script=Latin}]+)*/gu;

// A comma cues a short pause within one provider request. Existing punctuation
// and line breaks already mark a boundary, and joined words stay together.
export function cueAudioManagerLanguagePauses(text: string) {
  return text.replace(
    /(?<=[က-ဪါ-ှဿ])[\t ]+(?=\p{Script=Latin})|(?<=\p{Script=Latin})[\t ]+(?=[က-ဪါ-ှဿ])/gu,
    ", ",
  );
}

function paceForScript(text: string, activeSeconds: number) {
  let burmese = 0;
  for (const { segment } of burmeseLetters.segment(text)) {
    if (/[က-အဣ-ဪ]/u.test(segment)) burmese++;
  }
  const english = [...text.matchAll(englishWords)].length;
  // Active speech excludes quiet gaps. These are approximate rates from the
  // approved-reference Burmese and English samples, in letter groups or words per second.
  const expected = burmese / 10.5 + english / 4;
  if (expected < 2 || activeSeconds < 1.75) return 1;
  const ratio = activeSeconds / expected;
  if (Math.abs(ratio - 1) < 0.07) return 1;
  return Math.max(0.94, Math.min(1.06, 1 + (ratio - 1) * 0.4));
}

function balanceLoudness(samples: Int16Array, rate: number) {
  const window = Math.round(rate / 50);
  const powers: number[] = [];
  let peak = 0;
  for (let start = 0; start < samples.length; start += window) {
    const end = Math.min(start + window, samples.length);
    let sum = 0;
    for (let i = start; i < end; i++) {
      peak = Math.max(peak, Math.abs(samples[i]));
      sum += samples[i] * samples[i];
    }
    powers.push(sum / (end - start));
  }
  const strongest = powers.reduce((max, power) => Math.max(max, power), 0);
  const voiced = powers.filter((power) => power > Math.max(100 ** 2, strongest * 0.04 ** 2));
  if (!voiced.length) return samples;
  const rms = Math.sqrt(voiced.reduce((sum, power) => sum + power, 0) / voiced.length);
  // One gain per part targets -21 dBFS active RMS with up to 10 dB of boost.
  // Leave 3 dB of sample-peak headroom before MP3 encoding.
  const gain = Math.min(3.162, (32768 * 10 ** (-21 / 20)) / rms, (32768 * 10 ** (-3 / 20)) / peak);
  return Int16Array.from(samples, (sample) => Math.round(sample * gain));
}

export function balanceAudioManagerVoice(
  parts: { text: string; samples: Int16Array; sentenceEnd: boolean }[],
  rate: number,
  speed: number,
) {
  const relative = voxPaceFactors(parts, rate);
  return parts.map((part, index) => {
    const absolute = paceForScript(part.text, voxVoicedSeconds(part.samples, rate));
    const correction = Math.max(0.92, Math.min(1.08, absolute * relative[index]));
    const pace = Math.max(0.8, Math.min(1.2, speed * correction));
    const samples = pitchPreservingSpeed(part.samples, rate, pace);
    return { ...part, samples: balanceLoudness(samples, rate) };
  });
}
