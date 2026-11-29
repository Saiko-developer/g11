import annotations from "./grade10-phrase-annotations.json";
import type { ReadingGroup } from "./phrase-types";

const phrases: Readonly<Partial<Record<string, readonly ReadingGroup[]>>> = annotations;

export function getGrade10ReadingPhrases(unit: number, paragraph: number) {
  return phrases[`${unit}:${paragraph}`];
}
