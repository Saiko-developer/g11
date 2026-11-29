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
        expect(phrase.my, `${label}, ${phrase.en}`).toMatch(/[\u1000-\u109f]/);
        expect(phrase.my).not.toMatch(/[A-Za-z]{3,}|\n/);
        if (phrase.pronunciation) {
          expect(phrase.en).toContain(phrase.pronunciation.word);
          expect(phrase.pronunciation.my).toMatch(/[\u1000-\u109f]/);
          pronounced++;
        }
      }
    });
    expect(pronounced).toBeGreaterThan(0);
  });
});
