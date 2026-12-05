import { grade12ReadingSplitScriptVersion } from "../classroom/grade12-reading-split";

type ClipPosition = {
  id: string;
  lesson_id: string;
  segment_order: number;
  source: string;
  teachingTitle?: string;
  script_version?: string;
};
export type ClipDisplayPosition = { displayLessonId: string; displayOrder: number };

/** Insert supplemental clips after the authored children of their title. */
export function clipDisplayPositions(
  clips: ClipPosition[],
  createdAt: ReadonlyMap<string, string | undefined>,
) {
  const anchors = new Map<string, ClipPosition>();
  for (const clip of clips) {
    if (clip.source === "supplemental" || !clip.teachingTitle) continue;
    const previous = anchors.get(clip.teachingTitle);
    if (!previous || previous.segment_order < clip.segment_order)
      anchors.set(clip.teachingTitle, clip);
  }

  const positioned = clips.map((clip) => ({
    clip,
    anchor:
      clip.source === "supplemental" && clip.teachingTitle
        ? anchors.get(clip.teachingTitle)
        : undefined,
  }));
  const lessonId = (item: (typeof positioned)[number]) =>
    item.clip.script_version === grade12ReadingSplitScriptVersion
      ? "g12-u1-reading-split"
      : item.anchor?.lesson_id ?? item.clip.lesson_id;
  positioned.sort(
    (a, b) =>
      lessonId(a).localeCompare(lessonId(b), undefined, { numeric: true }) ||
      (a.anchor?.segment_order ?? a.clip.segment_order) -
        (b.anchor?.segment_order ?? b.clip.segment_order) ||
      Number(Boolean(a.anchor)) - Number(Boolean(b.anchor)) ||
      a.clip.segment_order - b.clip.segment_order ||
      (createdAt.get(a.clip.id) ?? "").localeCompare(createdAt.get(b.clip.id) ?? "") ||
      a.clip.id.localeCompare(b.clip.id),
  );
  const count = new Map<string, number>();
  return new Map(
    positioned.map((item) => {
      const displayLessonId = lessonId(item);
      const displayOrder = (count.get(displayLessonId) ?? 0) + 1;
      count.set(displayLessonId, displayOrder);
      return [item.clip.id, { displayLessonId, displayOrder }] as const;
    }),
  );
}
