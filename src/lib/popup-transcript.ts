/** Validate script, not semantic accuracy. Never reconstruct missing speech. */
export function validPopupTranscript(text: string) {
  const normalized = text.normalize("NFC");
  return /[\p{L}\p{N}]/u.test(normalized) &&
    !Array.from(normalized).some((ch) =>
      /[\p{L}\p{M}\p{N}]/u.test(ch) &&
      !/[\p{Script=Myanmar}\p{Script=Latin}0-9]/u.test(ch)
    );
}

/** Stable, complete sentence chunks. Never commit an unfinished streaming sentence. */
export function takePopupVoiceChunks(text: string, from: number, final: boolean, emitted = 0) {
  const sentences: { text: string; end: number }[] = [];
  let start = from;
  for (let i = from; i < text.length; i++) {
    const ch = text[i];
    if (!/[။!?\.]/u.test(ch)) continue;
    if (!final && i + 1 >= text.length) break;
    if (ch === "." && (/\d/.test(text[i-1] ?? "") && /\d/.test(text[i+1] ?? "") ||
      /\b(?:Mr|Mrs|Ms|Dr|No|e\.g|i\.e|[A-Z])$/i.test(text.slice(start,i)))) continue;
    if (ch === "." && !/[\s\p{Script=Myanmar}]/u.test(text[i+1] ?? " ")) continue;
    const piece = text.slice(start,i+1).trim();
    if (piece) sentences.push({ text: piece, end: i+1 });
    start = i+1;
  }
  if (final) {
    const rest = text.slice(start).trim();
    if (rest) sentences.push({ text: rest, end: text.length });
  }
  const chunks: string[] = [];
  let next = from;
  for (let i = 0; i < sentences.length; i++) {
    const first = sentences[i];
    const second = sentences[i+1];
    const opening = emitted + chunks.length < 2;
    // Later short sentences can share one request. Wait for a second complete
    // sentence, but never hold a long sentence or an already-final response.
    if (!opening && first.text.length < 130 && !second && !final) break;
    if (!opening && second && first.text.length < 130 &&
        first.text.length + second.text.length + 1 <= 240) {
      chunks.push(first.text + " " + second.text);
      next = second.end;
      i++;
    } else {
      chunks.push(first.text);
      next = first.end;
    }
  }
  return { chunks, next: final ? text.length : next };
}
