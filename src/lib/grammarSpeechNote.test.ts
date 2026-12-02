import { expect, it } from "vitest";
import { unit1Grammar } from "@/data/grade12/unit1-grammar";
import { cueAtPlayback, grammarSupportCues, grammarSupportExample } from "./grammarSpeechNote";

it("uses full examples present in an approved-style Must script and skips introductions and grammar labels", () => {
  const script =
    "ဒီနေ့ Grammar ထဲမှာ Must ဆိုတာကို လေ့လာကြရအောင်။ " +
    "လိုအပ်ချက် ဥပမာ 'I must call my mother tonight' လို့ ပြောတယ်။ " +
    "Passengers must wear a seatbelt ဆိုတာမျိုးပေါ့။ " +
    "You mustn't enter without permission ဆိုတာ တားမြစ်ချက်ပါ။ " +
    "You don't have to come ဆိုတာ လာဖို့ မလိုတာပါ။";
  const samples = grammarSupportCues(script);
  expect(samples.map(({ sentence }) => sentence)).toEqual([
    "I must call my mother tonight",
    "Passengers must wear a seatbelt",
    "You mustn't enter without permission",
    "You don't have to come",
  ]);
  const must = unit1Grammar.sections.find((section) => section.titleEn === "Must")!;
  expect(grammarSupportExample(must, samples[2].sentence)).toMatchObject({
    focus: ["mustn't"],
    fromScript: true,
    rule: expect.stringContaining("တားမြစ်"),
  });
  expect(grammarSupportExample(must, samples[3].sentence)).toMatchObject({
    focus: ["don't have to"],
    fromScript: true,
    formula: "Subject + do / does not have to + base verb",
  });
  expect(cueAtPlayback(samples, 99, 100)).toBe(3);
  expect(grammarSupportExample(must, must.text.mistakes[0].wrongEn)?.fromScript).toBe(false);
});
