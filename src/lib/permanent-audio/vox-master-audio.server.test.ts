import { expect, it } from "vitest";
import { VOX_MASTER_DEFAULTS } from "./vox-cloud-settings";
import {
  masterVoxPart,
  measureVoxVoice,
  requireAudibleVox,
  voxVoiceFlags,
} from "./vox-master-audio.server";

const rate = 24000;
function tone(seconds: number, hz: number, volume: number) {
  return Int16Array.from({ length: seconds * rate }, (_, index) =>
    Math.round(volume * Math.sin((2 * Math.PI * hz * index) / rate)),
  );
}

it.each([
  ["short Burmese", "နေကောင်းလား။", 1],
  ["long Burmese", "ဒီနေ့ အတန်းမှာ နမူနာ ဝါကျကို အတူတူ လေ့လာကြမယ်။", 8],
  ["English", "First read the whole sentence then look for the main verb.", 6],
  ["mixed", "ဒီ ဝါကျမှာ main verb ကို ရှာကြည့်ပါ။", 5],
])("normalizes independent %s recordings while retaining pitch", (_, text, length) => {
  const baseline = measureVoxVoice(tone(3, 120, 4200), rate);
  const quiet = masterVoxPart(tone(length, 120, 1200), rate, text, VOX_MASTER_DEFAULTS, baseline);
  const loud = masterVoxPart(tone(length, 120, 12000), rate, text, VOX_MASTER_DEFAULTS, baseline);
  const result = [quiet, loud].map(({ samples }) => measureVoxVoice(samples, rate));
  for (const metrics of result) {
    expect(metrics.activeDbfs).toBeCloseTo(-20, 0);
    expect(metrics.medianPitchHz).toBeCloseTo(baseline.medianPitchHz!, 0);
    expect(metrics.peakDbfs).toBeLessThan(-3);
  }
  expect(result[0].duration).toBeCloseTo(result[1].duration, 2);
  if (length === 1) expect(result[0].duration).toBe(length);
  if (length === 6) expect(result[0].duration).toBeLessThan(length);
});

it("flags large pitch and loudness shifts and rejects inaudible output", () => {
  const baseline = measureVoxVoice(tone(3, 120, 4200), rate);
  const changed = measureVoxVoice(tone(3, 220, 31000), rate);
  expect(voxVoiceFlags(changed, baseline, 7)).toEqual(
    expect.arrayContaining(["speaking-rate", "pitch", "loudness", "possible-speaker-drift"]),
  );
  expect(() => requireAudibleVox(new Int16Array(rate), rate)).toThrow(/too little audible/);
});
