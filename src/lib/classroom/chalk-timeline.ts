// Adapted from Chalk's src/lib/timeline.ts (MIT, Neeraj Sharma, 2026).
// See docs/third-party/chalk-MIT.txt. No wall clock or secondary player.
// The original English-only normalization and fuzzy fallback are deliberately
// replaced: Myanmar letters/marks must survive, and ambiguous cues stay static.

export type VisualAnchor = { anchors: readonly string[] };

const normalize = (text: string) =>
  text.normalize("NFC").toLowerCase().replace(/\s+/gu, " ").trim();
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Character position within the actual bilingual narration, not a word timestamp. */
export function cueFraction(narration: string, cue: string): number | null {
  const source = normalize(narration);
  const phrase = normalize(cue);
  if (!source || !phrase) return null;
  const index = source.indexOf(phrase);
  if (index < 0 || source.indexOf(phrase, index + 1) !== -1) return null;
  // Do not anchor a Latin word inside another word (e.g. "he" in "the").
  if (/^[a-z0-9]/u.test(phrase) && /[a-z0-9]/u.test(source[index - 1] ?? "")) return null;
  if (/[a-z0-9]$/u.test(phrase) && /[a-z0-9]/u.test(source[index + phrase.length] ?? ""))
    return null;
  return index / source.length;
}

export type ReviewedCue = { anchor: string; startSeconds: number | null };

/** Use only existing teacher-reviewed recording marks. Interpolate between
 * those marks; without them, use narration position (not a word timestamp).
 * Never accept contradictory, out-of-range or ambiguous marks. */
export function cueClock(narration: string, duration: number, reviewed: readonly ReviewedCue[] = []) {
  const marks: {fraction:number;seconds:number}[] = [{fraction:0,seconds:0}];
  if (Number.isFinite(duration) && duration > 0) {
    for (const mark of reviewed) {
      const fraction = cueFraction(narration, mark.anchor);
      const seconds = mark.startSeconds;
      const previous = marks.at(-1)!;
      if (fraction === null || seconds === null || !Number.isFinite(seconds) ||
        fraction <= previous.fraction || seconds <= previous.seconds || seconds >= duration) continue;
      marks.push({fraction,seconds});
    }
    marks.push({fraction:1,seconds:duration});
  }
  return (phrase: string): number | null => {
    if (!Number.isFinite(duration) || duration <= 0) return null;
    const fraction = cueFraction(narration,phrase);
    if (fraction === null) return null;
    const index = marks.findIndex(mark=>mark.fraction>=fraction);
    if(index===0)return 0;
    const left=marks[index-1],right=marks[index];
    return left.seconds+(right.seconds-left.seconds)*(fraction-left.fraction)/(right.fraction-left.fraction);
  };
}

/** Chalk-style drawing progress. Unknown or untrusted timing = visible, not a fabricated cue. */
export function visualTimeline<T extends VisualAnchor>(
  items: readonly T[],
  narration: string,
  duration: number,
  reviewed: readonly ReviewedCue[] = [],
  exact=false,
) {
  const clock = cueClock(narration,duration,reviewed);
  return items.map((item) => {
    const times = item.anchors.map(clock).filter((time): time is number => time !== null);
    const timed = times.length > 0;
    const start = timed ? Math.max(0, Math.min(...times) - (exact?0:0.15)) : 0;
    return { item, start, drawDur: timed ? clamp(duration - start, 0.15, 0.8) : 0, timed };
  });
}

export function visibleAt<T>(
  timeline: readonly { item: T; start: number; drawDur: number; timed: boolean }[],
  seconds: number,
) {
  const elapsed = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  return timeline.map(({ item, start, drawDur, timed }) => ({
    item,
    // A scene starts with context available. Intra-clip cues reveal only on
    // reaching their approximate phrase position; rewind removes them again.
    visible: !timed || elapsed >= start,
    progress: drawDur ? clamp((elapsed - start) / drawDur, 0, 1) : 1,
  }));
}
