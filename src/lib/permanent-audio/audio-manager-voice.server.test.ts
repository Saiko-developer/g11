import { expect, it } from "vitest";
import {
  balanceAudioManagerVoice,
  cueAudioManagerLanguagePauses,
} from "./audio-manager-voice.server";

const rate = 24000;
const tone = (length: number, level: number) =>
  Int16Array.from({ length: Math.round(length * rate) }, (_, i) =>
    Math.round(level * Math.sin((2 * Math.PI * 160 * i) / rate)),
  );
const part = (length: number, level: number, text = "") => ({
  text,
  samples: tone(length, level),
  sentenceEnd: true,
});
const rms = (samples: Int16Array) =>
  Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);

it("balances independent levels with constant gain while keeping silence and pitch", () => {
  const quiet = part(1, 1300);
  quiet.samples.fill(0, 0, 1000);
  const [a] = balanceAudioManagerVoice([quiet], rate, 1);
  const [b] = balanceAudioManagerVoice([part(1, 12000)], rate, 1);
  expect(a.samples.subarray(0, 1000).every((sample) => sample === 0)).toBe(true);
  expect(a.samples[1101] / quiet.samples[1101]).toBeCloseTo(
    a.samples[1201] / quiet.samples[1201],
    1,
  );
  expect(Math.abs(20 * Math.log10(rms(a.samples.subarray(1000)) / rms(b.samples)))).toBeLessThan(
    0.2,
  );
  expect(Math.max(...b.samples)).toBeLessThan(24000);
});

it("gently narrows the pace gap between takes of the same mixed-language script", () => {
  const text =
    "ဒီဝါကျမှာ main verb ကို ရှာပါ။ Read the sentence first, then tell me who performs the action.";
  const [fast] = balanceAudioManagerVoice([part(3, 4500, text)], rate, 1);
  const [slow] = balanceAudioManagerVoice([part(7, 4500, text)], rate, 1);
  expect(fast.samples.length / rate).toBeGreaterThan(3);
  expect(fast.samples.length / rate).toBeLessThan(3.22);
  expect(slow.samples.length / rate).toBeLessThan(7);
  expect(slow.samples.length / rate).toBeGreaterThan(6.5);
});

it("adds short pause cues at language switches and preserves spoken text", () => {
  const mixed = "ဒီနေ့ Present Simple ကို လေ့လာမယ်။ She reads every morning. နောက်ဝါကျကို ကြည့်ပါ။";
  expect(cueAudioManagerLanguagePauses(mixed)).toBe(
    "ဒီနေ့, Present Simple, ကို လေ့လာမယ်။ She reads every morning. နောက်ဝါကျကို ကြည့်ပါ။",
  );
  const marked = "ဒီနေ့၊ English စာရေးနည်း\nRead this.\nEnglishစာ";
  expect(cueAudioManagerLanguagePauses(marked)).toBe(
    "ဒီနေ့၊ English, စာရေးနည်း\nRead this.\nEnglishစာ",
  );
  expect(cueAudioManagerLanguagePauses("Only English words.")).toBe("Only English words.");
  expect(cueAudioManagerLanguagePauses("မြန်မာစာ သီးသန့်ပါ။")).toBe("မြန်မာစာ သီးသန့်ပါ။");
});
