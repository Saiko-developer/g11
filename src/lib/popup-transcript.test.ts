import { expect, it } from "vitest";
import { plainPopupSpeech, tutorSpeechChunks } from "./tutor/adaptive";
import { validPopupTranscript, takePopupVoiceChunks, splitPopupReply } from "./popup-transcript";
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

it("emits the first complete sentence and groups later complete sentences", () => {
  const sentences = ["ကိုယ့်အတွေးကို တခြားသူနားလည်အောင် ပြောဖို့လည်း သုံးတယ်။", "ဒီဖတ်စာမှာ ဘာသာစကားကို ရှုထောင့်အမျိုးမျိုးကနေ ကြည့်ကြမယ်။", "နားမလည်တဲ့နေရာမှာ ကြားဖြတ်မေးနိုင်တယ်နော်။", "ကဲ၊ ပထမဝါကျကို ကြည့်ကြရအောင်။"];
  const input = sentences.join(" ");
  const first = takePopupVoiceChunks(sentences[0] + " " + sentences[1].slice(0, 10), 0, false);
  expect(first.chunks).toEqual([sentences[0]]);
  const second = takePopupVoiceChunks(input, first.next, true, 1);
  expect(second.chunks).toEqual([sentences.slice(1).join(" ")]);
});
it("does not emit an unfinished sentence", () => {
  expect(takePopupVoiceChunks("ဒီအဆင့်တွေမှာ မလိုအပ်တဲ့ Processing Time", 0, false).chunks).toEqual([]);
});

it("removes unsupported Popup speech symbols without removing enclosed words", () => {
  expect(plainPopupSpeech("**It was** (a Honda Fit car) [past tense] {noun phrase} and/or step-by-step။"))
    .toBe("It was a Honda Fit car past tense noun phrase and or step by step။");
  expect(plainPopupSpeech("**ဒါဟာ** (တခြားကားမဟုတ်ဘဲ) Honda Fit ကားလေး ဖြစ်တယ်။"))
    .toBe("ဒါဟာ တခြားကားမဟုတ်ဘဲ Honda Fit ကားလေး ဖြစ်တယ်။");
});
it("sanitizes Popup chunks after grammar expansion, while leaving Tutor behavior unchanged", () => {
  const scenes = [{ oral: "**It was** (a Honda Fit car) that my parents bought for me. V1/V2/V3", board: "" }];
  const popup = tutorSpeechChunks(scenes, true).map(c => c.text).join(" ");
  expect(popup).not.toMatch(/[()[\]{}/*\p{Pd}−]/u);
  expect(popup).toContain("It was a Honda Fit car that my parents bought for me.");
  expect(popup).toContain("Verb Form One");
  expect(tutorSpeechChunks(scenes).map(c => c.text).join(" ")).toContain("**It was**");
});

it("converts meaningful symbols and removes formatting in Popup speech", () => {
  expect(plainPopupSpeech("Not only + Subject 1 + but also + Subject 2")).toBe("Not only plus Subject 1 plus but also plus Subject 2");
  expect(plainPopupSpeech("100% & **noun_phrase** # @")).toBe("100 percent and noun phrase");
  expect(plainPopupSpeech("မြန်မာစာ။ + - _ & % # @")).not.toMatch(/[+_&%#@*\p{Pd}]/u);
});
it("releases two later complete sentences before a third is available", () => {
  const input = "ဒီဝါကျကို ကြည့်ပါ။ အဓိပ္ပာယ်ကို နားလည်ပါ။ ";
  const result = takePopupVoiceChunks(input, 0, false, 1);
  expect(result.chunks).toEqual([input.trim()]);
});

it("keeps screen notes out of spoken text, including streamed markers", () => {
  const oral = "Not only ကို ဝါကျအစမှာ ထားလျှင် inversion သုံးရမယ်။";
  for (const marker of ["@@NOTE@@", "[[screen-note]]", "[[SCREEN_NOTE]]"]) {
    for (let n = 1; n < marker.length; n++) {
      expect(splitPopupReply(oral + marker.slice(0, n)).oral).toBe(oral);
    }
    const result = splitPopupReply(oral + marker + "\nNot only + Subject", true);
    expect(result.oral).toBe(oral);
    expect(result.note.trim()).toBe("Not only + Subject");
    expect(result.hasNote).toBe(true);
  }
  expect(splitPopupReply("A [word] is useful.", true).oral).toBe("A [word] is useful.");
});
