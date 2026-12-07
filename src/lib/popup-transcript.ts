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
    // Only the opening sentence is sent alone immediately. Subsequent groups
    // amortize request overhead, but never split a complete sentence here.
    if (emitted + chunks.length === 0) {
      chunks.push(first.text);
      next = first.end;
      continue;
    }
    let combined = first.text;
    let end = i;
    while (end + 1 < sentences.length && end - i < 2 &&
      combined.length + 1 + sentences[end + 1].text.length <= 300) {
      combined += " " + sentences[++end].text;
    }
    // Release two complete sentences promptly instead of waiting for a third.
    // Hold only a short single trailing sentence until more text or final.
    if (!final && end === sentences.length - 1 && end - i < 1 && combined.length < 180) break;
    chunks.push(combined);
    next = sentences[end].end;
    i = end;
  }
  return { chunks, next: final ? text.length : next };
}

/** Notes are display-only. Recognize both the canonical and observed legacy
 * markers, even if the model streams them across multiple deltas. Hold a
 * partial marker suffix until it is resolved, so it can never enter speech.
 */
export function splitPopupReply(raw: string, final = false) {
  const marker = /@@NOTE@@|\[\[screen[-_ ]note\]\]/i.exec(raw);
  if (marker) return { oral: raw.slice(0, marker.index), note: raw.slice(marker.index + marker[0].length), hasNote: true };
  {
    const lower = raw.toLowerCase();
    let hold = 0;
    for (const token of ["@@note@@", "[[screen-note]]", "[[screen_note]]", "[[screen note]]"]) {
      for (let n = 1; n < token.length; n++) {
        if (lower.endsWith(token.slice(0, n))) hold = Math.max(hold, n);
      }
    }
    if (hold && (!final || hold >= 2)) return { oral: raw.slice(0, -hold), note: "", hasNote: false };
  }
  return { oral: raw, note: "", hasNote: false };
}

