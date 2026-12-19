/** Exact spoken text, split into readable cues. Timing is proportional until a
 * recording has measured word timestamps; never synthesize or rewrite words. */
export function narrationCaptions(text: string): string[] {
  const normalized = text.trim().replace(/\s+/gu, " ");
  if (!normalized) return [];
  const sentences = normalized.match(/[^။!?]+[။!?]*|[။!?]+/gu) ?? [normalized];
  const cues: string[] = [];
  for (const sentence of sentences) {
    const words = typeof Intl.Segmenter === "function"
      ? Array.from(new Intl.Segmenter(/\p{Script=Myanmar}/u.test(sentence) ? "my" : "en", {granularity:"word"}).segment(sentence), part => part.segment)
      : sentence.match(/\S+\s*|\s+/gu) ?? [];
    let cue = "";
    for (const word of words) {
      if (cue.trim() && (cue + word).length > 110) { cues.push(cue.trim()); cue = ""; }
      cue += word;
    }
    if (cue.trim()) cues.push(cue.trim());
  }
  return cues;
}

export function captionAt(cues: string[], elapsed: number, duration: number): string {
  if (!cues.length) return "";
  if (!Number.isFinite(duration) || duration <= 0) return cues[0];
  const total = cues.reduce((n, cue) => n + Array.from(cue).length, 0);
  const position = Math.min(total, Math.max(0, (Number.isFinite(elapsed) ? elapsed : 0) / duration * total));
  let passed = 0;
  for (const cue of cues) {
    passed += Array.from(cue).length;
    if (position < passed) return cue;
  }
  return cues[cues.length - 1];
}
