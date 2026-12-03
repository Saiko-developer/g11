import { createHash } from "node:crypto";
import { audioDb, stored } from "@/lib/permanent-audio/store.server";
import {
  correctedGrammarRecording,
  grade12GrammarApprovedRouting,
} from "@/lib/permanent-audio/grade12-grammar-approved-routing";
import { inspectMp3 } from "@/lib/permanent-audio/codec.server";
import { lessonClipCount, type ReadingLesson } from "./types";
import { forbiddenGrade12Speech } from "./grade12-narration";

export async function orderedClips(lesson: ReadingLesson) {
  const { audioCatalog } = await import("@/lib/permanent-audio/catalog.server");
  const catalog = await audioCatalog();
  if (lesson.existingAudio)
    return lesson.existingAudio.map((ref) => {
      const clip = catalog.find(
        (c) =>
          c.grade === 12 &&
          c.source === "grade12-grammar" &&
          c.lesson_id === ref.lessonId &&
          c.segment_order === ref.index + 1,
      );
      if (!clip) throw Error("Grade 12 Grammar audio mapping is unavailable.");
      return clip;
    });
  return catalog
    .filter((c) => c.grade === 12 && c.lesson_id === lesson.id)
    .sort((a, b) => a.segment_order - b.segment_order);
}

export async function grade12Draft(lesson: ReadingLesson) {
  const clips = await orderedClips(lesson);
  const { data, error } = await audioDb()
    .from("lesson_mp3_catalog")
    .select(
      "id,script_draft,approved_version,removed_from_lesson,versions:lesson_mp3_versions!lesson_mp3_versions_clip_id_fkey(id,script_text,created_at)",
    )
    .eq("grade", 12)
    .eq("unit", lesson.unit)
    .eq("section", lesson.section ?? "reading")
    .not("versions.script_text", "is", null)
    .order("created_at", { referencedTable: "versions", ascending: false })
    .order("id", { referencedTable: "versions", ascending: false })
    .limit(1, { referencedTable: "versions" });
  if (error) throw Error("Grade 12 narration drafts are unavailable.");
  const rows = new Map((data ?? []).map((row) => [row.id, row]));
  const corrections = clips.map((clip) => {
    const id = rows.get(clip.id)?.approved_version;
    return lesson.existingAudio && id
      ? correctedGrammarRecording(clip.lesson_id, clip.segment_order - 1, id)
      : undefined;
  });
  const audioVersions = lesson.existingAudio
    ? clips.map(
        (clip, i) => corrections[i]?.recording ?? rows.get(clip.id)?.approved_version ?? null,
      )
    : [];
  const approved = new Map<string, string | null>();
  if (audioVersions.some(Boolean)) {
    const { data, error } = await audioDb()
      .from("lesson_mp3_versions")
      .select("id,script_text")
      .in("id", audioVersions.filter(Boolean))
      .eq("status", "approved")
      .not("storage_path", "is", null)
      .is("audio_deleted_at", null);
    if (error) throw Error("Grade 12 Grammar audio is unavailable.");
    for (const row of data ?? []) approved.set(row.id, row.script_text);
  }
  const narration = clips.map((clip, index) => {
    const row = rows.get(clip.id);
    const text = lesson.existingAudio
      ? (approved.get(audioVersions[index] ?? "") ?? clip.text)
      : (row?.script_draft ?? row?.versions?.[0]?.script_text ?? clip.text);
    return text;
  });
  const hash = createHash("sha256")
    .update(JSON.stringify([lesson, narration]))
    .digest("hex");
  return {
    clips,
    narration,
    ...(lesson.existingAudio && { audioVersions }),
    hash,
    valid:
      clips.length === lessonClipCount(lesson) &&
      (lesson.existingAudio
        ? audioVersions.every(
            (id, i) =>
              rows.get(clips[i].id)?.removed_from_lesson ||
              (id && approved.has(id) && (!corrections[i] || Boolean(approved.get(id)?.trim()))),
          )
        : narration.every((text) => text.trim() && !forbiddenGrade12Speech.test(text))),
  };
}

export async function grade12Publication(lesson: ReadingLesson) {
  const { data, error } = await audioDb()
    .from("classroom_publications")
    .select("*")
    .eq("lesson_id", lesson.id)
    .eq("version", lesson.version)
    .maybeSingle();
  if (error?.code === "42703") return null; // Preview can review drafts before the migration.
  if (error) throw Error("Grade 12 script review is unavailable.");
  if (
    !data ||
    !Array.isArray(data.narration) ||
    data.narration.length !== lessonClipCount(lesson) ||
    data.narration.some((text: unknown) => typeof text !== "string")
  )
    return null;
  return {
    hash: data.content_hash as string,
    narration: data.narration as string[],
    ...(Array.isArray(data.audio_versions) &&
      data.audio_versions.length === data.narration.length && {
        audioVersions: data.audio_versions as (string | null)[],
      }),
  };
}

export async function grade12ClassroomAudio(
  lesson: ReadingLesson,
  cursor: number,
  approvedText: string,
  verifyOnly = false,
  pinnedVersion?: string | null,
) {
  const clips = await orderedClips(lesson);
  const clip = clips[cursor];
  const missing = () =>
    Response.json(
      {
        error: "approved_audio_required",
        message: "ဒီအပိုင်းအတွက် ဆရာအတည်ပြုထားတဲ့ အသံဖိုင်ကို စောင့်နေပါတယ်။",
      },
      { status: 409 },
    );
  if (!clip) return missing();
  const { data: row, error } = await audioDb()
    .from("lesson_mp3_catalog")
    .select("approved_version,removed_from_lesson")
    .eq("id", clip.id)
    .maybeSingle();
  if (error) throw error;
  if (row?.removed_from_lesson)
    return new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
  if (!row) return missing();
  const currentId = row.approved_version;
  const knownRoute =
    grade12GrammarApprovedRouting[clip.lesson_id as keyof typeof grade12GrammarApprovedRouting];
  const correction =
    lesson.existingAudio && clip.segment_order === 1
      ? pinnedVersion && knownRoute?.recording === pinnedVersion
        ? knownRoute
        : currentId
          ? correctedGrammarRecording(clip.lesson_id, 0, currentId)
          : undefined
      : undefined;
  const recording = pinnedVersion ?? correction?.recording ?? currentId;
  const source =
    correction && recording === correction.recording
      ? clips.find((item) => item.lesson_id === correction.lessonId && item.segment_order === 1)
      : clip;
  if (!recording || !source) return missing();
  const { data: version, error: versionError } = await audioDb()
    .from("lesson_mp3_versions")
    .select("clip_id,script_hash,script_text,status,storage_path,audio_deleted_at")
    .eq("id", recording)
    .maybeSingle();
  if (versionError) throw versionError;
  if (
    !version?.storage_path ||
    version.status !== "approved" ||
    version.audio_deleted_at ||
    version.clip_id !== source.id ||
    version.script_hash !== source.script_hash ||
    (version.script_text ?? source.text) !== approvedText
  )
    return missing();
  if (verifyOnly) return Response.json({ ok: true });
  const bytes = await stored(version.storage_path);
  if (!bytes) return missing();
  inspectMp3(bytes);
  return new Response(new Uint8Array(bytes).buffer, {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, no-store" },
  });
}
