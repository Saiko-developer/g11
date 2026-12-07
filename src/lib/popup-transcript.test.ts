import { expect, it } from "vitest";
import { validPopupTranscript, takePopupVoiceChunks } from "./popup-transcript";
it("accepts Myanmar and English, rejects the reported mixed-script error", () => {
  expect(validPopupTranscript("Exercise C ကို ဘယ်လိုရေးရမလဲ။")).toBe(true);
  expect(validPopupTranscript("Exercise C को बलो लेख्नुपर्छ को तिनप्यपेबाओ")).toBe(false);
  expect(validPopupTranscript("")).toBe(false);
  expect(validPopupTranscript("Exercise C, question 3")).toBe(true);
});
it("retains the decimal and final short remainder", () => {
  const input = "The number is 3.5. နောက်တစ်ခုကို ကြည့်ပါ။";
  expect(takePopupVoiceChunks(input, 0, true).chunks.join(" ")).toBe(input);
});
