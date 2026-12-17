import { describe, expect, it } from "vitest";
import { splitWhiteboardFriendlyClip } from "./teaching-script";

describe("whiteboard-friendly narration splitting", () => {
  it("keeps short narration together", () => {
    const text = "People are kind. လူတွေက ကြင်နာတတ်ပါတယ်။";
    expect(splitWhiteboardFriendlyClip(text)).toEqual([text]);
  });
  it("preserves every word and the order at sentence boundaries", () => {
    const sentences = ["First explain the subject.", "Then explain the verb.", "Next explain the meaning.", "Finally explain the passive voice."];
    const text = sentences.join(" ");
    const result = splitWhiteboardFriendlyClip(text);
    expect(result.length).toBeGreaterThan(1);
    expect(result.join(" ")).toBe(text);
    expect(result.every(clip => clip.endsWith("."))).toBe(true);
  });
  it("does not cut a long unsplittable sentence", () => {
    const text = "word ".repeat(100).trim() + "။";
    expect(splitWhiteboardFriendlyClip(text)).toEqual([text]);
  });
  it("splits Burmese sentence boundaries without losing characters", () => {
    const text = "ပထမအချက်ကို ရှင်းပြမယ်။ဒုတိယအချက်ကို ရှင်းပြမယ်။တတိယအချက်ကို ရှင်းပြမယ်။နောက်ဆုံးအချက်ကို ရှင်းပြမယ်။";
    const result = splitWhiteboardFriendlyClip(text);
    expect(result.length).toBeGreaterThan(1);
    expect(result.join("")).toBe(text);
  });
});
