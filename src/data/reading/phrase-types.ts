export type ReadingPhrase = {
  en: string;
  my: string;
  pronunciation?: { word: string; my: string };
};
type Sentence = readonly ReadingPhrase[];
export type ReadingGroup = readonly Sentence[];
