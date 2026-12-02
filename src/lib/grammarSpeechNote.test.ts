import { expect, it } from "vitest";
import { unit1Grammar } from "@/data/grade12/unit1-grammar";
import { grammarSupportCues, grammarSupportExample, localGrammarClipNote, readVerifiedGrammarCues, verifiedGrammarCueIndex } from "./grammarSpeechNote";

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
  expect(grammarSupportExample(must, must.text.mistakes[0].wrongEn)?.fromScript).toBe(false);
});

it("switches notes at checked timestamps and rejects invalid cue sheets", () => {
  const first = { atSeconds: 0, title: "Use", rule: "General use" };
  const next = { atSeconds: 31, title: "Example", rule: "Explain the example" };
  const cues = readVerifiedGrammarCues([first, next], 90);
  expect(verifiedGrammarCueIndex(cues, 30.99)).toBe(0);
  expect(verifiedGrammarCueIndex(cues, 31)).toBe(1);
  expect(readVerifiedGrammarCues([first, { ...next, atSeconds: 0 }], 90)).toEqual([]);
  expect(readVerifiedGrammarCues([first, next], 31)).toEqual([]);
});

it("selects the first covered Apposition teaching point in a Grade 10 clip", () => {
  const text = "နှစ်ကြောင်းစလုံးမှာ Bagan အသုံးပြုထားတယ်။ ကိုယ်တိုင် စစ်ချင်ရင် စမ်းပါ။";
  expect(localGrammarClipNote("1c-apposition-s1", text, 1)?.sentence)
    .toBe("Bagan is an ancient capital of Myanmar.");
  expect(localGrammarClipNote("1c-apposition-s1", "ကဲ စလိုက်ရအောင်။", 1)).toBeUndefined();
});
