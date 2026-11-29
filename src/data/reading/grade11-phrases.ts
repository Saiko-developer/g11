import annotations from "./grade11-phrase-annotations.json";
import type { ReadingGroup } from "./phrase-types";

const phrases: Readonly<Partial<Record<string, readonly ReadingGroup[]>>> = annotations;

export function getGrade11ReadingPhrases(paragraphId: string) {
  return phrases[paragraphId];
}
