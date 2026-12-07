import { describe, expect, it } from "vitest";
import { matchingNarration, pcmSamples } from "./live-narration.server";
describe("Tutor Live narration validation", () => {
  it("accepts punctuation and whitespace differences", () => {
    expect(matchingNarration("Present Perfect. သင်ကြမယ်။", "present perfect သင်ကြမယ်")).toBe(true);
  });
  it("rejects omitted or added teaching content", () => {
    expect(matchingNarration("She has not gone.", "She has gone.")).toBe(false);
    expect(matchingNarration("Hello.", "Hello everyone.")).toBe(false);
    expect(matchingNarration("", "")).toBe(false);
  });
  it("decodes little-endian signed PCM and rejects partial samples", () => {
    expect([...pcmSamples(new Uint8Array([0, 128, 255, 127, 1, 0]))]).toEqual([-32768, 32767, 1]);
    expect(() => pcmSamples(new Uint8Array([0]))).toThrow();
  });
});
