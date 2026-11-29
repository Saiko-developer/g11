import { describe, expect, it } from "vitest";
import grade11Unit7 from "../grade11/textbook/unit7-text.json";
import grade11Upper from "../grade11/textbook/upper-lesson-text.json";
import { getGrade10ReadingPhrases } from "./grade10-phrases";
import { getGrade11ReadingPhrases } from "./grade11-phrases";
import type { ReadingGroup, ReadingPhrase } from "./phrase-types";

const units = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const grade10 = import.meta.glob<{
  default: {
    sections: {
      reading_passage?: { paragraphs: { paragraph_id: number; english_text: string }[] };
    }[];
  };
}>("../textbookUnit*.json", { eager: true });
const grade11 = import.meta.glob<{
  default: { code: string; blocks: { t: string; area: string; id: string; x: string }[] }[];
}>("../grade11/textbook/unit[1-6].json", { eager: true });

function verifyParagraph(groups: readonly ReadingGroup[] | undefined, original: string) {
  expect(groups?.length, original).toBeGreaterThan(0);
  const phrases = groups!.flat(2);
  expect(
    phrases
      .map(({ en }) => en)
      .join(" ")
      .replace(/\s+/g, " "),
  ).toBe(
    original
      .replace(/\*\*|<\/?u>/g, "")
      .replace(/\s+/g, " ")
      .trim(),
  );
  for (const phrase of phrases) {
    expect(phrase.my, phrase.en).toMatch(/[\u1000-\u109f]/);
    expect(phrase.my, phrase.en).not.toMatch(/[A-Za-z\n]/);
    if (phrase.pronunciation) {
      expect(phrase.en).toContain(phrase.pronunciation.word);
      expect(phrase.pronunciation.my).toMatch(/[\u1000-\u109f]/);
    }
  }
  return phrases;
}

function verifyPhraseDetail(phrases: ReadingPhrase[]) {
  const shortPhrases = phrases.filter(({ en }) => en.trim().split(/\s+/).length <= 4);
  expect(shortPhrases.length / phrases.length).toBeGreaterThan(0.9);
  expect(phrases.some(({ pronunciation }) => pronunciation)).toBe(true);
}

describe("Grade 10 and 11 reading annotations", () => {
  it.each(units)("preserves the source of every Grade 10 Unit %i paragraph", (unit) => {
    const { sections } = grade10[`../textbookUnit${unit}.json`].default;
    const paragraphs = sections.flatMap((s) => s.reading_passage?.paragraphs ?? []);
    expect(paragraphs.length).toBeGreaterThan(0);
    verifyPhraseDetail(
      paragraphs.flatMap(({ paragraph_id, english_text }) =>
        verifyParagraph(getGrade10ReadingPhrases(unit, paragraph_id), english_text),
      ),
    );
  });

  it.each(units)("preserves the source of every Grade 11 Unit %i paragraph", (unit) => {
    const paragraphs =
      unit <= 6
        ? grade11[`../grade11/textbook/unit${unit}.json`].default
            .find((section) => section.code === `${unit}A`)!
            .blocks.filter((b) => b.t === "para" && b.area === "lesson")
            .map((b) => ({ id: b.id, en: b.x }))
        : unit === 7
          ? grade11Unit7.reading.filter((b) => b.t === "para").map((b) => ({ id: b.id, en: b.x }))
          : grade11Upper.units[`${unit}` as keyof typeof grade11Upper.units].reading.filter(
              (b) => b.t === "para",
            );
    expect(paragraphs.length).toBeGreaterThan(0);
    verifyPhraseDetail(
      paragraphs.flatMap(({ id, en }) => verifyParagraph(getGrade11ReadingPhrases(id), en)),
    );
  });

  it("keeps a figurative phrase together with its contextual Burmese meaning", () => {
    expect(getGrade11ReadingPhrases("9-reading-text-1")?.flat(2)).toContainEqual(
      expect.objectContaining({
        en: "in the fast lane",
        my: "အလျင်စလို ဖြတ်သန်းနေရသော လမ်းကြောင်းပေါ်တွင်",
      }),
    );
  });
});
