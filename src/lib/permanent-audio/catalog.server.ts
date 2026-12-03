import { canGenerateTeachingScript } from "../classroom/teaching-script";
import { grade12AdditionalClassrooms } from "@/data/classroom/grade12-units";
import { grade12Unit1Lessons } from "@/data/classroom/grade12-unit1";
import { grade11AuthoredClips, grade11AudioHash } from "../grade11GrammarAudioCache.server";
import { methodLessons } from "../classroom/method-lessons";
import { readingLessons } from "../classroom/lessons";
import { lessonClipCount, stepAt } from "../classroom/types";
import { classroomAudioIdentity } from "../classroom/audio.server";
import { additionalGrammar } from "@/data/grade12/additionalGrammar";
import { unit1Grammar } from "@/data/grade12/unit1-grammar";
import { unit2Grammar } from "@/data/grade12/unit2-grammar";
import { unit3Grammar } from "@/data/grade12/unit3-grammar";
import { unit4Grammar } from "@/data/grade12/unit4-grammar";
import { chunkScript } from "../grammarSpeechChunks";
import { sanitizeForSpeech } from "../sanitizeSpeech";
import { createHash } from "node:crypto";
import { audioDb } from "./store.server";
import type { AudioCatalogRow } from "./types";

export const AUDIO_GRADES = [10, 11, 12] as const;
export type AudioClip = {
  id: string;
  grade: (typeof AUDIO_GRADES)[number];
  unit: number;
  lesson_id: string;
  section: string;
  segment_id: string;
  segment_order: number;
  script_hash: string;
  script_version: string;
  text: string;
  source: "walkthrough" | "classroom" | "grade12-grammar" | "supplemental";
  lessonTitle?: string;
  teachingTitle?: string;
  part?: { clip: number; number: number; total: number };
  legacy_bucket?: string;
  legacy_path?: string;
  pilot: boolean;
};
export function usesTeachingScriptReview(clip: AudioClip) {
  return clip.source === "classroom" && canGenerateTeachingScript(clip.grade, clip.unit, clip.section);
}
export function canEditAudioScript(clip: AudioClip) {
  if (usesTeachingScriptReview(clip)) return false;
  return (
    clip.source === "classroom" ||
    clip.source === "walkthrough" ||
    clip.source === "grade12-grammar" ||
    clip.source === "supplemental"
  );
}
let catalog: Promise<AudioClip[]> | undefined;
export function audioCatalog(): Promise<AudioClip[]> {
  return (catalog ??= (async () => {
    const clips: AudioClip[] = [];
    const positions = new Map<number, number>();
    for (const item of grade11AuthoredClips()) {
      const hash = await grade11AudioHash(item.text),
        order = (positions.get(item.unit) ?? 0) + 1;
      positions.set(item.unit, order);
      clips.push({
        id: `walkthrough-${hash}`,
        grade: 11,
        unit: item.unit,
        lesson_id: `g11-u${item.unit}-grammar-walkthrough`,
        section: "grammar",
        segment_id: hash,
        segment_order: order,
        script_hash: hash,
        script_version: "g11-grammar-v1",
        text: item.text,
        source: "walkthrough",
        legacy_bucket: "grade11-grammar-audio",
        legacy_path: `clips/${hash}.wav`,
        pilot: true,
      });
    }
    for (const lesson of [
      ...methodLessons,
      ...readingLessons,
      ...Object.values(grade12AdditionalClassrooms).flatMap((unit) =>
        Object.values(unit).filter((lesson) => lesson.section !== "grammar"),
      ),
      ...Object.values(grade12Unit1Lessons).filter(
        (lesson) => lesson.section && lesson.section !== "grammar",
      ),
    ])
      for (let cursor = 0; cursor < lessonClipCount(lesson); cursor++) {
        const item = await classroomAudioIdentity(lesson, cursor);
        const { segment, parts, originalCursor, partIndex } = stepAt(lesson, cursor);
        clips.push({
          id: `classroom-${item.hash}`,
          grade: lesson.grade,
          unit: lesson.unit,
          lesson_id: lesson.id,
          section: lesson.section ?? "reading",
          segment_id: String(cursor),
          segment_order: cursor + 1,
          script_hash: item.hash,
          script_version: `${item.version}:${lesson.teachingRevision ?? "legacy"}`,
          text: item.text,
          source: "classroom",
          teachingTitle: `${lesson.id}:${segment.id}`,
          ...(parts
            ? { part: { clip: originalCursor + 1, number: partIndex + 1, total: parts.length } }
            : {}),
          ...(lesson.grade !== 12 && {
            legacy_bucket: "classroom-narration",
            legacy_path: item.path,
          }),
          pilot: lesson.grade === 12 || lesson.grade === 10 || lesson.section === "grammar",
        });
      }
    for (const { unit, sections } of [
      unit1Grammar,
      unit2Grammar,
      unit3Grammar,
      unit4Grammar,
      ...Object.values(additionalGrammar),
    ]) {
      for (const section of sections) {
        const lessonId = section.id;
        const text = sanitizeForSpeech(section.oral.scriptMy);
        if (!text) continue;
        for (const [index, narration] of chunkScript(text).entries()) {
          const hash = createHash("sha256")
            .update(JSON.stringify([lessonId, index, narration, "g12-grammar-v1"]))
            .digest("hex");
          clips.push({
            id: `g12-grammar-${hash}`,
            grade: 12,
            unit,
            lesson_id: lessonId,
            section: "grammar",
            segment_id: String(index),
            segment_order: index + 1,
            script_hash: hash,
            script_version: "g12-grammar-v1",
            text: narration,
            source: "grade12-grammar",
            lessonTitle: section.titleEn,
            pilot: true,
          });
        }
      }
    }
    return clips;
  })());
}

export const isSupplementalClipId = (id: string) => id.startsWith("teaching-extra-");

export function supplementalClip(row: AudioCatalogRow): AudioClip[] {
  if (!isSupplementalClipId(row.id) || !row.authored_script ||
      (row.grade !== 10 && row.grade !== 11 && row.grade !== 12)) return [];
  const { id, grade, unit, lesson_id, section, segment_id, segment_order, script_hash, script_version } = row;
  return [{
    id, grade, unit, lesson_id, section, segment_id, segment_order, script_hash, script_version,
    text: row.authored_script,
    source: "supplemental",
    teachingTitle: segment_id.startsWith("title:") ? segment_id.slice(6) : undefined,
    lessonTitle: "Supplemental narration",
    pilot: true,
  }];
}

export async function supplementalClips(ids: string[]) {
  const clips: AudioClip[] = [];
  const requested = [...new Set(ids.filter(isSupplementalClipId))];
  for (let offset = 0; offset < requested.length; offset += 40) {
    const { data, error } = await audioDb()
      .from("lesson_mp3_catalog").select("*").in("id", requested.slice(offset, offset + 40));
    if (error) throw Error("Could not load supplemental narration.");
    clips.push(...(data as AudioCatalogRow[]).flatMap(supplementalClip));
  }
  return clips;
}

export async function findAudioClip(id: string) {
  if (isSupplementalClipId(id)) return (await supplementalClips([id]))[0];
  return (await audioCatalog()).find((clip) => clip.id === id);
}
