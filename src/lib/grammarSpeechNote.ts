/** Keep the note brief and cut at a grapheme boundary for Burmese text. */
export function grammarSpeechNote(script: string) {
  const text = script.trim().replace(/\s+/gu, " ");
  const sentences = text.match(/^[^။!?]+[။!?]+(?:\s*[^။!?]+[။!?]+)?/u)?.[0] ?? text;
  if (sentences.length <= 260) return sentences;
  if (typeof Intl.Segmenter !== "function")
    return Array.from(sentences).slice(0, 260).join("") + "…";
  const cut = new Intl.Segmenter("my", { granularity: "grapheme" })
    .segment(sentences)
    .containing(260)?.index;
  return cut ? sentences.slice(0, cut).trimEnd() + "…" : sentences;
}
