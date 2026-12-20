// Studio operations are draft-only. The existing Director validator is the
// publication gate; never mutate an approved recording or revision here.
import { z } from "zod";
import { directorDraftSchema, type DirectorDraft } from "./lesson-director";
import { elementSchema, type BoardElement } from "./schema";
import { directorCues, timingIssues, timingRows, type DirectorTiming } from "./director-timing";
import { cueFraction, type ReviewedCue } from "../chalk-timeline";
import { shapeOf } from "./shapes";

export const studioSelectionSchema = z
  .object({ page: z.number().int().min(0).max(11), id: z.string().min(1).max(40) })
  .strict();
export type StudioSelection = z.infer<typeof studioSelectionSchema>;
export const studioCommandSchema = z
  .object({
    instruction: z.string().trim().min(1).max(1500),
    profile: z.string().max(2000).optional(),
    selection: studioSelectionSchema.optional(),
  })
  .strict();
export type StudioCommand = z.infer<typeof studioCommandSchema>;
export const studioDraftSchema = z
  .object({ version: z.string().min(1), draft: directorDraftSchema })
  .strict();
export type StudioDraft = z.infer<typeof studioDraftSchema>;

export function replacePages(draft: DirectorDraft, pages: DirectorDraft["pages"]): DirectorDraft {
  const allowed = new Set(directorCues(pages, draft.narration).map((c) => c.anchor));
  const timing = draft.timing
    ? { ...draft.timing, marks: draft.timing.marks.filter((m) => allowed.has(m.anchor)) }
    : undefined;
  return { ...draft, pages, timing: timing?.marks.length ? timing : undefined };
}
export function applyStudioResponse(
  draft: DirectorDraft,
  raw: unknown,
  selection?: StudioSelection,
): DirectorDraft {
  if (selection) {
    const page = draft.pages[selection.page];
    if (!page?.elements.some((e) => e.id === selection.id))
      throw Error("Selected object no longer exists");
    const parsed = z.object({ element: elementSchema }).strict().parse(raw);
    if (parsed.element.id !== selection.id) throw Error("Selected object ID changed");
    const pages = draft.pages.map((p, i) =>
      i === selection.page
        ? { ...p, elements: p.elements.map((e) => (e.id === selection.id ? parsed.element : e)) }
        : p,
    );
    return directorDraftSchema.parse(replacePages(draft, pages));
  }
  const result = z.object({ pages: directorDraftSchema.shape.pages }).strict().parse(raw);
  return directorDraftSchema.parse(replacePages(draft, result.pages));
}
export function orderedElements(elements: BoardElement[], narration: string) {
  return [...elements].sort(
    (a, b) =>
      (a.cue ? (cueFraction(narration, a.cue) ?? Infinity) : -1) -
      (b.cue ? (cueFraction(narration, b.cue) ?? Infinity) : -1),
  );
}
export function deleteObject(elements: BoardElement[], id: string) {
  const removed = new Set([id]);
  for (const el of elements)
    if (el.type === "highlight" && removed.has(el.target)) removed.add(el.id);
  return elements.filter((e) => !removed.has(e.id));
}
export function moveObject(el: BoardElement, dx: number, dy: number): BoardElement {
  if ("x1" in el) return { ...el, x1: el.x1 + dx, x2: el.x2 + dx, y1: el.y1 + dy, y2: el.y2 + dy };
  if ("cx" in el) return { ...el, cx: el.cx + dx, cy: el.cy + dy };
  if ("x" in el) return { ...el, x: el.x + dx, y: el.y + dy };
  if (el.type === "path") return { ...el, points: el.points.map(([x, y]) => [x + dx, y + dy]) };
  return el;
}
export function resizeObject(el: BoardElement, scale: number): BoardElement {
  if ("x1" in el)
    return { ...el, x2: el.x1 + (el.x2 - el.x1) * scale, y2: el.y1 + (el.y2 - el.y1) * scale };
  if ("w" in el) return { ...el, w: Math.round(el.w * scale), h: Math.round(el.h * scale) };
  if (el.type === "circle") return { ...el, r: Math.round(el.r * scale) };
  if (el.type === "ellipse")
    return { ...el, rx: Math.round(el.rx * scale), ry: Math.round(el.ry * scale) };
  if (el.type === "icon") return { ...el, size: Math.round((el.size ?? 90) * scale) };
  if (el.type === "text") {
    const sizes = ["sm", "md", "lg", "xl"] as const;
    return {
      ...el,
      size: sizes[Math.max(0, Math.min(3, sizes.indexOf(el.size ?? "md") + (scale > 1 ? 1 : -1)))],
    };
  }
  if (el.type === "path") {
    const [x, y] = el.points[0] ?? [0, 0];
    return { ...el, points: el.points.map(([a, b]) => [x + (a - x) * scale, y + (b - y) * scale]) };
  }
  return el;
}
export function studioWarnings(draft: DirectorDraft): string[] {
  const warnings = new Set<string>();
  for (const [i, p] of draft.pages.entries()) {
    const text = p.elements
      .filter((e) => e.type === "text" || e.type === "note")
      .map((e) => shapeOf(e, (id) => p.elements.find((x) => x.id === id)).bbox);
    for (let a = 0; a < text.length; a++)
      for (let b = a + 1; b < text.length; b++) {
        const x = text[a],
          y = text[b],
          w = Math.min(x.x + x.w, y.x + y.w) - Math.max(x.x, y.x),
          h = Math.min(x.y + x.h, y.y + y.h) - Math.max(x.y, y.y);
        if (w > 8 && h > 8) warnings.add("Page " + (i + 1) + ": possible overlapping text");
      }
    if (p.elements.length > 10) warnings.add("Page " + (i + 1) + ": check visual density");
  }
  if (draft.pages.length > 4)
    warnings.add("Check that page changes are necessary for this lesson.");
  if (!draft.timing?.marks.length) warnings.add("Audio cues are estimated; listen and review.");
  return [...warnings];
}
/** Conservative waveform-based suggestions, NOT speech recognition or exact
 * word alignment. Keep teacher-reviewed marks and use nearby quiet bins only. */
export function suggestStudioTiming(
  draft: DirectorDraft,
  duration: number,
  peaks: number[],
  legacy: readonly ReviewedCue[] = [],
): DirectorTiming | undefined {
  if (!Number.isFinite(duration) || duration <= 0 || peaks.length < 20) return;
  const rows = timingRows(draft.pages, draft.narration, duration, draft.timing, legacy);
  const fixed = new Map(
    [...legacy, ...(draft.timing?.marks ?? [])]
      .filter((m) => m.startSeconds !== null)
      .map((m) => [m.anchor, m.startSeconds!]),
  );
  const marks: DirectorTiming["marks"] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i],
      existing = fixed.get(row.anchor);
    const prev = marks.at(-1)?.startSeconds ?? 0;
    const upper =
      rows
        .slice(i + 1)
        .map((r) => fixed.get(r.anchor))
        .find((v) => v !== undefined) ?? duration;
    if (existing !== undefined) {
      marks.push({ anchor: row.anchor, startSeconds: existing });
      continue;
    }
    if (row.fraction === 0) {
      marks.push({ anchor: row.anchor, startSeconds: 0 });
      continue;
    }
    const candidates = peaks
      .map((peak, j) => ({ peak, at: ((j + 0.5) * duration) / peaks.length }))
      .filter(
        (c) =>
          Math.abs(c.at - row.seconds) <= Math.min(1.5, duration * 0.04) &&
          c.at > prev + 0.02 &&
          c.at < upper - 0.02 &&
          c.peak < 0.16,
      );
    candidates.sort((a, b) => Math.abs(a.at - row.seconds) - Math.abs(b.at - row.seconds));
    const at = candidates[0]?.at;
    if (at !== undefined)
      marks.push({ anchor: row.anchor, startSeconds: Math.round(at * 100) / 100 });
  }
  const timing = { duration, marks };
  return marks.length && !timingIssues(timing, draft.pages, draft.narration).length
    ? timing
    : undefined;
}
