/** Validate script, not semantic accuracy. Never reconstruct missing speech. */
export function validPopupTranscript(text: string) {
  const normalized = text.normalize("NFC");
  return /[\p{L}\p{N}]/u.test(normalized) &&
    !Array.from(normalized).some((ch) =>
      /[\p{L}\p{M}\p{N}]/u.test(ch) &&
      !/[\p{Script=Myanmar}\p{Script=Latin}0-9]/u.test(ch)
    );
}

/** Stable sentence boundaries for streaming: keep decimals, abbreviations and partial delimiters intact. */
export function takePopupVoiceChunks(text: string, from: number, final: boolean) {
  const chunks: string[] = [];
  let start = from;
  for (let i = from; i < text.length; i++) {
    const ch = text[i];
    if (!/[။!?\.]/u.test(ch)) continue;
    if (!final && i + 1 >= text.length) break;
    if (ch === "." && (/\d/.test(text[i-1] ?? "") && /\d/.test(text[i+1] ?? "") || /\b(?:Mr|Mrs|Ms|Dr|No|e\.g|i\.e|[A-Z])$/i.test(text.slice(start,i)))) continue;
    if (ch === "." && !/[\s\p{Script=Myanmar}]/u.test(text[i+1] ?? " ") ) continue;
    const piece = text.slice(start,i+1).trim();
    if (piece.length >= (from === 0 && chunks.length === 0 ? 100 : 180)) { chunks.push(piece); start=i+1; }
  }
  if (final) { const rest=text.slice(start).trim(); if(rest) chunks.push(rest); start=text.length; }
  return { chunks, next:start };
}
