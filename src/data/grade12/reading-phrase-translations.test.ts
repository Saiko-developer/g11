import { describe, expect, it } from "vitest";
import { additionalUnits, isAdditionalUnit } from "./additionalUnits";
import { getReadingPhraseTranslation } from "./reading-phrase-translations";
import { textbookUnits } from "./textbookUnits";
import core from "./unit1-core.json";

const units = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

function passage(unit: (typeof units)[number]) {
  if (isAdditionalUnit(unit)) return additionalUnits[unit].passage;
  const texts = unit === 1 ? core.paragraphs : textbookUnits[unit].reading;
  return texts.map((en) => ({ en, heading: /^\d+\. /.test(en) }));
}

describe("Grade 12 reading annotations", () => {
  it.each(units)("covers every Unit %i reading paragraph with its exact English text", (unit) => {
    let pronounced = 0;
    let phrases = 0;
    let shortPhrases = 0;
    passage(unit).forEach(({ en, heading }, index) => {
      const groups = getReadingPhraseTranslation(unit, index + 1);
      if (heading) {
        expect(groups).toBeUndefined();
        return;
      }
      const label = `Unit ${unit}, reading block ${index + 1}`;
      expect(groups?.length, label).toBeGreaterThan(0);
      const annotations = groups!.flat(2);
      expect(
        annotations
          .map((phrase) => phrase.en)
          .join(" ")
          .replace(/\s+/g, " "),
        label,
      ).toBe(
        en
          .replace(/\*\*|<\/?u>/g, "")
          .replace(/\s+/g, " ")
          .trim(),
      );
      for (const phrase of annotations) {
        phrases++;
        if (phrase.en.trim().split(/\s+/).length <= 4) shortPhrases++;
        expect(phrase.my, `${label}, ${phrase.en}`).toMatch(/[\u1000-\u109f]/);
        expect(phrase.my).not.toMatch(/[A-Za-z]|\n/);
        if (phrase.pronunciation) {
          expect(phrase.en).toContain(phrase.pronunciation.word);
          expect(phrase.pronunciation.my).toMatch(/[\u1000-\u109f]/);
          pronounced++;
        }
      }
    });
    expect(pronounced).toBeGreaterThan(0);
    expect(shortPhrases / phrases).toBeGreaterThan(0.9);
  });
});

it("breaks the Unit 1 home passage into small phrases without repeating the meaning of say", () => {
  const sentences = getReadingPhraseTranslation(1, 3)!.flat();
  expect(sentences[0].map(({ en }) => en)).toEqual([
    "‘Home’",
    "may be considered",
    "the ‘birthplace’",
    "of manners.",
  ]);
  expect(sentences[1].slice(0, 6)).toEqual([
    { en: "Children hear", my: "ကလေးများ ကြားရသည်" },
    { en: "what", my: "… သော အရာကို" },
    { en: "the elders", my: "လူကြီးများ" },
    { en: "around them", my: "မိမိတို့အနီးရှိ" },
    { en: "say", my: "ပြောဆိုသည်" },
    { en: "and see", my: "လည်း မြင်ရသည်" },
  ]);
});

it("keeps colour idioms together with contextual Burmese meanings", () => {
  const phrases = [2, 3, 5].flatMap((paragraph) =>
    getReadingPhraseTranslation(5, paragraph)!.flat(2),
  );
  expect(phrases).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ en: "once in a blue moon,", my: "ဖြစ်ခဲလှစွာ" }),
      expect.objectContaining({ en: "the green light,", my: "ဆက်လက်လုပ်ဆောင်ခွင့်" }),
      expect.objectContaining({
        en: "is caught red-handed,",
        my: "လက်ပူးလက်ကြပ် ဖမ်းမိသည်",
      }),
    ]),
  );
});
