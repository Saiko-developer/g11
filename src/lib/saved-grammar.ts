export type GrammarItem = { text: string; translation: string; answer: string };
export type SavedGrammar = {
  source: string;
  title: string;
  instructions: string;
  grade?: number;
  reference?: string;
  date: string;
  count: number;
  items: GrammarItem[];
};
export function grammarItems(value: unknown): GrammarItem[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is GrammarItem =>
      typeof item?.text === "string" &&
      typeof item.answer === "string" &&
      typeof item.translation === "string",
  );
}
