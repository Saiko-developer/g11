import { chalkHash, chalkRecordSchema, directorRecordSchema } from "./chalk-engine/record.server";
import { validateNarrationCues, type GeneratedPages } from "./chalk-engine/validated";
import { whiteboardFailureReason, type WhiteboardAttempt } from "./teaching-script-generation.server";
import unit2ReadingDrafts from "@/data/classroom/grade12-unit2-reading-board-drafts.json";
import unit3ReadingDrafts from "@/data/classroom/grade12-unit3-reading-board-drafts.json";
import splitBoardDrafts from "@/data/classroom/grade12-unit1-reading-split-board-drafts.json";
import { grade12ReadingSplitLesson, isGrade12ReadingSplitClip } from "./grade12-reading-split";
import { createHash } from "node:crypto";
import { z } from "zod";
import { grade12Skills, grade12Units, type Grade12Skill } from "@/data/grade12/syllabus";
import readingSheets from "@/data/classroom/grade12-unit1-reading-board-notes.json";
import { readingCueSentences, validReadingTimes, type ReadingTiming } from "./reading-cues";
import authored from "@/data/classroom/grade12-board-notes.json";
import { grade12Publication, orderedClips } from "./grade12-review.server";
import type { ReadingLesson } from "./types";
import { buildGrade12BoardLesson } from "./grade12-board-lesson";
import { validateFaithfulBoard } from "./script-faithful-board";
import { WHITEBOARD_BATCH_SIZE, whiteboardBatchPlan, boardSupportSchema, grade12BoardSupportKey } from "./grade12-board";
import { audioCatalog, supplementalClip, usesTeachingScriptReview } from "@/lib/permanent-audio/catalog.server";
import { clipDisplayPositions } from "@/lib/permanent-audio/clip-order";
import { audioDb, stored } from "@/lib/permanent-audio/store.server";
import { inspectMp3 } from "@/lib/permanent-audio/codec.server";
import { classroomAdmin } from "./db.server";
import type { AudioCatalogRow, AudioVersion } from "@/lib/permanent-audio/types";

type Approved = Pick<
  AudioVersion,
  | "id"
  | "clip_id"
  | "script_hash"
  | "script_text"
  | "status"
  | "storage_path"
  | "audio_deleted_at"
  | "bytes"
  | "duration"
>;
type CatalogRow = AudioCatalogRow & {
  split_source?: boolean;
  approved: Approved | Approved[] | null;
  latest: { script_text: string | null }[];
};
const digest = (input: string) => createHash("sha256").update(input).digest("hex");
const generatedDraftHash = (clip: string, hash: string) => digest(JSON.stringify(["g12-generated-board-draft-v1", clip, hash]));
const narrationWords = (text: string) => text.trim().replace(/\s+/gu, " ");
const sheetsByVersion = new Map(
  readingSheets.map((sheet) => [
    sheet.versionId,
    {
      ...sheet,
      cueVersion: digest(
        JSON.stringify([
          sheet.audioSha256,
          sheet.cues,
          sheet.cues.map((cue) =>
            readingCueSentences(cue).map(({ english, translation }) => [english, translation]),
          ),
        ]),
      ),
    },
  ]),
);
const timingHash = (
  clipId: string,
  narrationHash: string,
  timing: ReadingTiming,
  approved: boolean,
) =>
  digest(
    JSON.stringify([
      "g12-u1-reading-timing",
      approved,
      clipId,
      timing.versionId,
      narrationHash,
      timing.cueVersion,
    ]),
  );
const timingRecord = z.object({
  kind: z.literal("reading-timing"),
  times: z.array(z.number().finite().nullable()),
});
const headers = { "Cache-Control": "private, no-store" };
const bundled: Record<string, unknown> = authored;
const preparedUnit2Drafts: Record<string, { narrationHash: string; support: unknown }> = unit2ReadingDrafts;
const preparedUnit3Drafts: Record<string, { narrationHash: string; support: unknown }> = unit3ReadingDrafts;
const preparedSplitDrafts: Record<string, { narrationHash: string; support: unknown }> = splitBoardDrafts;

function bundledSupport(
  clip: { id: string; lesson_id: string; segment_order: number; source: string },
  hash: string,
) {
  const cue =
    bundled[grade12BoardSupportKey(clip.id, hash)] ??
    (clip.source === "classroom"
      ? bundled[`${clip.lesson_id}:${clip.segment_order}:${hash}`]
      : undefined);
  return boardSupportSchema.safeParse(cue).data ?? null;
}

export async function unit1PublishedSupport(lesson: ReadingLesson, narration: string[]) {
  const entries = await grade12BoardSection(1, lesson.section ?? "reading", true);
  const byScript = new Map(
    entries.map((entry) => [grade12BoardSupportKey(entry.id, entry.narrationHash), entry.support]),
  );
  return (await orderedClips(lesson)).map((clip, index) => {
    const text = narration[index];
    if (!text) return null;
    const hash = digest(text);
    return byScript.get(grade12BoardSupportKey(clip.id, hash)) ?? bundledSupport(clip, hash);
  });
}

export async function grade12BoardSection(
  unit: number, skill: Grade12Skill, review = false, splitReading = false,
  progressSignal?: AbortSignal,
  selectedClip?: string,
) {
  const db = audioDb();
  const catalogColumns = progressSignal
    ? "id,grade,unit,section,lesson_id,segment_id,segment_order,script_hash,script_version,approved_version,created_at,removed_from_lesson,split_source,script_draft,authored_script"
    : "*";
  const query = db
    .from("lesson_mp3_catalog")
    .select(
      `${catalogColumns},approved:lesson_mp3_versions!lesson_mp3_approved_fk(id,clip_id,script_hash,script_text,status,storage_path,audio_deleted_at,bytes,duration),latest:lesson_mp3_versions!lesson_mp3_versions_clip_id_fkey(script_text)`,
    )
    .eq("grade", 12)
    .eq("unit", unit)
    .eq("section", skill)
    .not("latest.script_text", "is", null)
    .order("created_at", { referencedTable: "latest", ascending: false })
    .order("id", { referencedTable: "latest", ascending: false })
    .limit(1, { referencedTable: "latest" });
  const reviewedUnitOne = unit === 1 && (skill === "listening" || skill === "speaking");
  const reviewSplitScripts = splitReading && review;
  const draftQuery = reviewedUnitOne || reviewSplitScripts
    ? db
        .from("classroom_script_drafts")
        .select("revision,reviewed_revision,reviewed_narration,narration")
        .eq("lesson_id", `g12-u1-${skill}`)
    : null;
  const supportQuery = db
    .from("grade12_classroom_board_support")
    .select("clip_id,narration_hash,support")
    .eq("unit", unit)
    .eq("section", skill);
  if(selectedClip){query.eq("id",selectedClip);supportQuery.eq("clip_id",selectedClip);query.not("removed_from_lesson","is",true);}
  if (progressSignal) {
    query.abortSignal(progressSignal);
    if (!reviewedUnitOne && !reviewSplitScripts) query.not("removed_from_lesson", "is", true);
    draftQuery?.abortSignal(progressSignal);
    supportQuery.abortSignal(progressSignal);
    // Only archival Unit 1 Reading timing can affect whether a board exists.
    if (unit !== 1 || skill !== "reading")
      supportQuery.or("support->>kind.is.null,support->>kind.neq.reading-timing");
  }
  const [{ data, error }, catalog, draftResult, { data: reviewed, error: supportError }] = await Promise.all([
    query,
    audioCatalog(),
    draftQuery?.maybeSingle() ?? { data: null, error: null },
    supportQuery,
  ]);
  if (error || draftResult.error) throw Error("Could not load the Grade 12 classroom catalog.");
  const draft = draftResult.data;
  const reviewedNarration: string[] =
    draft?.revision &&
    draft.revision === draft.reviewed_revision &&
    Array.isArray(draft.reviewed_narration) &&
    draft.reviewed_narration.every((text) => typeof text === "string")
      ? draft.reviewed_narration
      : [];
  const splitNarration: string[] =
    reviewSplitScripts && Array.isArray(draft?.narration) &&
    draft.narration.length === grade12ReadingSplitLesson.authoredNarration?.length &&
    draft.narration.every((text) => typeof text === "string")
      ? draft.narration
      : [];
  const canonical = new Map(
    catalog
      .filter((c) => c.grade === 12 && c.unit === unit && c.section === skill &&
        isGrade12ReadingSplitClip(c) === splitReading && (!selectedClip||c.id===selectedClip))
      .map((c) => [c.id, c]),
  );
  const rows = new Map(((data ?? []) as unknown as CatalogRow[]).map((row) => [row.id, row]));
  const clips = [...rows.values()].flatMap((row) => {
    if (row.removed_from_lesson) return [];
    const supplemental = splitReading ? [] : supplementalClip(row);
    const compiled = canonical.get(row.id);
    return supplemental.length ? supplemental : compiled ? [compiled] : [];
  });
  for (const clip of canonical.values()) {
    if (!rows.has(clip.id) && (reviewSplitScripts || reviewedNarration[clip.segment_order - 1]))
      clips.push(clip);
  }
  const positions = clipDisplayPositions(
    clips,
    new Map([...rows].map(([id, row]) => [id, row.created_at])),
  );
  const clipById = new Map(clips.map((clip) => [clip.id, clip]));
  const lessonRanks = new Map<string, number>();
  for (const clip of canonical.values()) {
    if (!lessonRanks.has(clip.lesson_id)) lessonRanks.set(clip.lesson_id, lessonRanks.size);
  }
  const ordered = [...positions].sort(
    ([, a], [, b]) =>
      (lessonRanks.get(a.displayLessonId) ?? Infinity) -
      (lessonRanks.get(b.displayLessonId) ?? Infinity),
  );

  if (supportError) {
    if (!["42P01", "PGRST205"].includes(supportError.code))
      throw Error("Could not read the reviewed classroom support.");
    if (!review) return [];
  }
  const notes = new Map<string, z.infer<typeof boardSupportSchema>>();
  const marks = new Map<string, (number | null)[]>();
  const chalk = new Map<string, GeneratedPages>();
  const directors = new Map<string,z.infer<typeof directorRecordSchema>[]>();
  for (const row of reviewed ?? []) {
    const key = grade12BoardSupportKey(row.clip_id, row.narration_hash);
    if (row.support?.kind === "intelligent-director-v1") {
      const record=directorRecordSchema.safeParse(row.support);
      if(record.success){
        const target=grade12BoardSupportKey(row.clip_id,record.data.targetHash);
        directors.set(target,[...(directors.get(target)??[]),record.data]);
      }
      continue;
    }
    if (row.support?.kind === "chalk-pages-v1") {
      const scene=chalkRecordSchema.safeParse(row.support);
      if(scene.success)chalk.set(key,scene.data.pages);
      continue;
    }
    const timing = timingRecord.safeParse(row.support);
    if (timing.success) marks.set(key, timing.data.times);
    else notes.set(key, boardSupportSchema.parse(row.support));
  }
  return ordered.map(([id], index) => {
    const row = rows.get(id);
    const base = clipById.get(id)!;
    const candidate = Array.isArray(row?.approved)
      ? row.approved.find((version) => version.id === row.approved_version)
      : row?.approved;
    const version =
      candidate &&
      row &&
      candidate.id === row.approved_version &&
      candidate.clip_id === id &&
      candidate.script_hash === row.script_hash &&
      candidate.status === "approved" &&
      candidate.storage_path &&
      candidate.bytes > 0 &&
      !candidate.audio_deleted_at
        ? candidate
        : null;
    const saved =
      splitNarration[base.segment_order - 1] ??
      row?.script_draft ??
      row?.latest?.[0]?.script_text ??
      (base.source === "classroom" ? reviewedNarration[base.segment_order - 1] : undefined) ??
      row?.authored_script ??
      base.text;
    // The original full recording would repeat the new continuation in class.
    const playbackVersion = row?.split_source && (version?.script_text ?? base.text) !== saved
      ? null
      : version;
    const text = playbackVersion && !review ? (playbackVersion.script_text ?? base.text) : saved;
    const narrationHash = digest(text);
    const director=playbackVersion && directors.get(grade12BoardSupportKey(id,narrationHash))
      ?.filter(r=>r.narration===text && validateNarrationCues(r.pages,text) && (r.mode==="whiteboard"?r.audioVersion===playbackVersion.id:r.audioVersion!==playbackVersion.id))
      .sort((a,b)=>b.approvedAt.localeCompare(a.approvedAt))[0];
    const chalkPages=director?.pages??chalk.get(grade12BoardSupportKey(id,chalkHash(id,narrationHash)));
    // Audio Manager already accepts an explicitly selected saved supplemental
    // script. Keep that exact revision separate from the catalog's base script.
    const savedSupplemental = base.source === "supplemental" &&
      row?.script_draft != null && row.script_draft === text;
    const key = grade12BoardSupportKey(id, narrationHash);
    const sheet =
      unit === 1 && skill === "reading" && version ? sheetsByVersion.get(version.id) : undefined;
    let readingTiming: ReadingTiming | undefined;
    if (
      sheet &&
      version?.duration &&
      version.script_text === text &&
      sheet.narrationHash === narrationHash
    ) {
      const timing: ReadingTiming = {
        versionId: version.id,
        cueVersion: sheet.cueVersion,
        duration: version.duration,
        cues: sheet.cues,
        draft: null,
        approved: null,
      };
      const savedTimes = (approved: boolean) => {
        const times = marks.get(
          grade12BoardSupportKey(id, timingHash(id, narrationHash, timing, approved)),
        );
        return times && validReadingTimes(times, timing.cues.length, timing.duration, approved)
          ? times
          : null;
      };
      timing.approved = savedTimes(true);
      if (review) timing.draft = savedTimes(false);
      readingTiming = timing;
    }
    const initial = readingTiming?.approved && readingTiming.cues[0];
    const support =
      notes.get(key) ??
      bundledSupport(base, narrationHash) ??
      (director
        ? boardSupportSchema.parse({
            title: director.pages[0].title,
            notes: director.pages.flatMap(p=>p.elements.flatMap(e=>e.type==="text"?[e.text]:[])).slice(0,6).filter(s=>s.trim()).concat(director.pages[0].title).slice(0,6),
            focus: [], formulas: [],
          })
        : null) ??
      (initial
        ? boardSupportSchema.parse({
            title: initial.title,
            notes: initial.notes.length ? initial.notes : [initial.title],
            focus: initial.focus,
            formulas: initial.formulas,
          })
        : null);
    // Progressive stages use the same reviewed timing storage as archival reading cues.
    // The cue digest binds timings to the exact stage content and approved recording.
    if (!progressSignal && !readingTiming && support?.progressiveStages?.length && version?.duration &&
        version.script_text === text) {
      const stages = support.progressiveStages;
      let previous = -1;
      const anchorsValid = stages.every(stage => {
        const position = text.indexOf(stage.anchor);
        if (position <= previous || text.indexOf(stage.anchor, position + 1) !== -1) return false;
        previous = position;
        return true;
      });
      if (anchorsValid) {
        const timing: ReadingTiming = {
          versionId: version.id,
          cueVersion: digest(JSON.stringify(stages)),
          duration: version.duration,
          cues: stages.map((stage, i) => ({
            id: id + ":stage:" + i, stage: "progressive", sentenceIds: [],
            anchor: stage.anchor, title: stage.title, notes: stage.notes,
            focus: stage.focus, formulas: stage.formulas, example: stage.example ?? "",
            incorrect: "", reviewFlag: "",
          })),
          draft: null, approved: null,
        };
        const savedTimes = (approved: boolean) => {
          const times = marks.get(grade12BoardSupportKey(id, timingHash(id, narrationHash, timing, approved)));
          return times && validReadingTimes(times, timing.cues.length, timing.duration, approved) ? times : null;
        };
        timing.approved = savedTimes(true);
        if (review) timing.draft = savedTimes(false);
        readingTiming = timing;
      }
    }
    const prepared = !review || (support && !(unit === 3 && skill === "reading")) ? undefined
      : reviewSplitScripts ? preparedSplitDrafts[base.segment_order]
      : unit === 2 && skill === "reading" ? preparedUnit2Drafts[id]
      : unit === 3 && skill === "reading" ? preparedUnit3Drafts[id]
      : undefined;
    // Only the draft lookup ignores layout whitespace. Approval still uses the exact saved hash.
    const matchingDraft = prepared &&
      (prepared.narrationHash === narrationHash ||
        (reviewSplitScripts && prepared.narrationHash === digest(base.text) &&
          narrationWords(base.text) === narrationWords(text)));
    const generatedDraft = review && !support ? notes.get(grade12BoardSupportKey(id, generatedDraftHash(id, narrationHash))) : undefined;
    return {
      id,
      text,
      narrationHash,
      ...(chalkPages && validateNarrationCues(chalkPages,text) ? { chalkPages, ...(director?{directorApproved:true,...(director.timing?{directorTiming:director.timing}:{})}:{}) } : {}),
      support,
      ...(generatedDraft ? { generatedDraft } : {}),
      ...((prepared && (matchingDraft
        ? { preparedDraft: boardSupportSchema.parse(prepared.support) }
        : { preparedDraftOutdated: true })) as {
          preparedDraft?: z.infer<typeof boardSupportSchema>;
          preparedDraftOutdated?: true;
        } | undefined),

      readingTiming,
      version: playbackVersion,
      title: base.lessonTitle,
      order: splitReading ? base.segment_order : index + 1,
      registered: Boolean(row),
      ...(progressSignal && row ? {audioSource:{
        lessonId:row.lesson_id, segmentId:row.segment_id, order:row.segment_order,
        scriptHash:savedSupplemental ? narrationHash : row.script_hash,
        scriptVersion:row.script_version,
        importable:(row.script_draft == null || savedSupplemental) && !usesTeachingScriptReview(base) && !splitReading,
      }} : {}),
      audioApproved: !!version && (version.script_text ?? base.text) === text,
    };
  });
}

export async function grade12PublishedBoard(unit: number, skill: Grade12Skill) {
  const ready = (entries: Awaited<ReturnType<typeof grade12BoardSection>>) =>
    entries.length > 0 &&
    entries.every((clip) => clip.support && clip.version) &&
    entries.some((clip) => !clip.support?.guidanceOnly);
  let entries: Awaited<ReturnType<typeof grade12BoardSection>> | undefined;
  if (unit === 1 && skill === "reading") {
    const publication = await grade12Publication(grade12ReadingSplitLesson);
    if (publication?.audioVersions) {
      const split = await grade12BoardSection(unit, skill, false, true);
      if (split.length === publication.narration.length && ready(split) &&
          split.every((clip, index) => clip.version?.id === publication.audioVersions?.[index] &&
            clip.text === publication.narration[index])) {
        entries = split;
      }
    }
  }
  entries ??= await grade12BoardSection(unit, skill);
  // A newly inserted clip is independent of all previously approved clips.
  // Keep the existing published classroom available while the insertion is
  // being prepared. The new ordered content version appears only once both
  // its exact whiteboard and its audio are approved.
  entries = entries.filter((clip) =>
    !clip.id.startsWith("teaching-extra-inserted-") || (clip.support && clip.version),
  );
  if (!ready(entries) && process.env.OWL_WHITEBOARD_PILOT === "true") {
    const { withStudioWhiteboard } = await import("./whiteboard-pilot-fallback.server");
    entries = await withStudioWhiteboard(unit, skill, entries);
  }
  if (!ready(entries)) return null;
  const title = grade12Units[unit - 1].title;
  const version = digest(
    JSON.stringify(entries.map((e) => [e.id, e.version!.id, e.narrationHash])),
  );
  const lesson = buildGrade12BoardLesson(
    unit,
    skill,
    title,
    version,
    entries.map((e) => ({
      id: e.id,
      text: e.text,
      support: e.support!,
    })),
  );
  if(unit===1 && ["reading","grammar","writing"].includes(skill)) {
    const durations=entries.flatMap((e,i)=>typeof e.version?.duration==="number"&&Number.isFinite(e.version.duration)&&e.version.duration>0?[[i,e.version.duration] as const]:[]);
    if(durations.length)lesson.approvedAudioDurations=Object.fromEntries(durations);
  }
  const boards = entries.flatMap(({ readingTiming: timing }, index) =>
    timing?.approved
      ? [
          [
            index,
            timing.cues.map((cue, i) => ({ ...cue, startSeconds: timing.approved![i] })),
          ] as const,
        ]
      : [],
  );
  if (boards.length) lesson.readingBoards = Object.fromEntries(boards);
  const scenes=entries.flatMap((e,i)=>e.chalkPages?[[i,e.chalkPages] as const]:[]);
  if(scenes.length)lesson.chalkPages=Object.fromEntries(scenes);
  const directorCursors=entries.flatMap((e,i)=>e.directorApproved?[i]:[]);
  if(directorCursors.length)lesson.directorApproved=directorCursors;
  const directorTimes=entries.flatMap((e,i)=>e.directorTiming?[[i,e.directorTiming] as const]:[]);
  if(directorTimes.length)lesson.directorTiming=Object.fromEntries(directorTimes);
  return {
    lesson,
    entries,
    support: entries.map((e) => e.support!),
    narration: entries.map((e) => e.text),
  };
}

export async function grade12BoardAudio(
  board: NonNullable<Awaited<ReturnType<typeof grade12PublishedBoard>>>,
  cursor: number,
  warm: boolean,
) {
  const media = board.entries[cursor]?.version;
  if (!media?.storage_path)
    return Response.json({ error: "approved_audio_required" }, { status: 409 });
  if (warm) return Response.json({ ok: true }, { headers });
  const bytes = await stored(media.storage_path);
  if (!bytes?.byteLength)
    return Response.json({ error: "classroom_audio_unavailable" }, { status: 503, headers });
  inspectMp3(bytes);
  return new Response(new Uint8Array(bytes).buffer, {
    headers: { ...headers, "Content-Type": "audio/mpeg" },
  });
}

const selection = z.object({
  unit: z.coerce.number().int().min(1).max(12),
  skill: z.enum(grade12Skills),
  layout: z.literal("split").optional(),
});
const timingUpdate = z.object({
  action: z.enum(["save-timing", "approve-timing"]),
  clip: z.string().min(1).max(150),
  narrationHash: z.string().regex(/^[a-f0-9]{64}$/),
  versionId: z.string().uuid(),
  cueVersion: z.string().regex(/^[a-f0-9]{64}$/),
  times: z.array(z.number().finite().nullable()).max(100),
});
const generate = z.object({ action: z.literal("generate"), clip: z.string().min(1).max(150) });
const generateBatch = z.object({ action: z.literal("generate-batch"), clips: z.array(z.string().min(1).max(150)).min(2).max(WHITEBOARD_BATCH_SIZE) });
const benchmarkBatch = z.object({ action: z.literal("benchmark-batch"), clips: z.array(z.string().min(1).max(150)).min(30).max(100) });
const update = z.object({
  clip: z.string().min(1).max(150),
  narrationHash: z.string().regex(/^[a-f0-9]{64}$/),
  support: boardSupportSchema,
});
const bulkApproval = z.object({ action: z.literal("approve-generated-batch"), drafts: z.array(update).min(1).max(100) });
type GeneratedBoard = { clip: string; narrationHash: string; support: z.infer<typeof boardSupportSchema> };
async function persistGeneratedBoards(drafts: GeneratedBoard[], unit: number, skill: Grade12Skill, userId: string) {
  const active = await audioDb().from("lesson_mp3_catalog").select("id").in("id", drafts.map(draft => draft.clip)).eq("removed_from_lesson", false);
  if (active.error || active.data?.length !== drafts.length) throw Error("A clip was removed during generation.");
  const { error } = await audioDb().from("grade12_classroom_board_support").upsert(
    drafts.map(draft => ({
      clip_id: draft.clip, narration_hash: generatedDraftHash(draft.clip, draft.narrationHash),
      unit, section: skill, support: draft.support, reviewed_by: userId, reviewed_at: new Date().toISOString(),
    })), { onConflict: "clip_id,narration_hash" },
  );
  if (error) throw Error("Generated draft storage failed.");
}
// JARVIS may only insert a missing draft for the same current narration.
export async function saveJarvisMissingBoard(unit:number,skill:Grade12Skill,clip:string,hash:string,support:z.infer<typeof boardSupportSchema>,userId:string){
  const entries=await grade12BoardSection(unit,skill,true,unit===1&&skill==="reading");
  const entry=entries.find(e=>e.id===clip&&e.registered&&e.narrationHash===hash);
  if(!entry)return "stale" as const;
  if(entry.support||entry.generatedDraft||entry.preparedDraft)return "existing" as const;
  const {error}=await audioDb().from("grade12_classroom_board_support").upsert({
    clip_id:clip,narration_hash:generatedDraftHash(clip,hash),unit,section:skill,
    support:boardSupportSchema.parse(support),reviewed_by:userId,reviewed_at:new Date().toISOString()
  },{onConflict:"clip_id,narration_hash",ignoreDuplicates:true});
  if(error)throw Error("JARVIS draft storage failed");
  return "saved" as const;
}
export async function grade12SupportReview(request: Request, userId: string) {
  if (!(await classroomAdmin(request)))
    return Response.json({ error: "forbidden" }, { status: 403 });
  const scope = selection.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!scope.success) return Response.json({ error: "invalid_section" }, { status: 400 });
  const { unit, skill } = scope.data;
  try {
    const splitReading = unit === 1 && skill === "reading" && scope.data.layout === "split";
    const entries = await grade12BoardSection(unit, skill, true, splitReading);
    if (request.method === "GET")
      return Response.json(
        { clips: entries.map(({ version: _version, ...entry }) => entry) },
        { headers },
      );
    const raw = await request.text();
    if (raw.length > 1200000) return Response.json({ error: "invalid_support" }, { status: 400 });
    const input: unknown = await new Response(raw).json().catch(() => null);
    const diagnostic = z.object({
      action:z.literal("diagnose-provider"),
      provider:z.enum(["openrouter","kilo","groq","gemini"]),
      mode:z.enum(["text","json","full"]),
      clip:z.string().min(1).max(200).optional(),
    }).safeParse(input);
    if(diagnostic.success){
      const {provider,mode,clip}=diagnostic.data;
      const selected=entries.find(entry=>entry.id===clip && entry.registered);
      if(mode==="full" && (!selected || selected.text.length>20000))
        return Response.json({error:"Select one saved narration clip of at most 20,000 characters."},{status:400,headers});
      const {diagnoseWhiteboardProvider}=await import("./teaching-script-generation.server");
      const result=await diagnoseWhiteboardProvider(provider,mode,request.signal,selected?.text??"",skill,unit);
      return Response.json({result},{headers});
    }
    const bulk = bulkApproval.safeParse(input);
    if (bulk.success) {
      if (unit === 1 && skill === "reading" && !splitReading)
        return Response.json({ error: "Use the original timing review controls." }, { status: 409 });
      const drafts = bulk.data.drafts;
      if (new Set(drafts.map(draft => draft.clip)).size !== drafts.length)
        return Response.json({ error: "Duplicate clip IDs." }, { status: 400 });
      if (drafts.some(draft => !entries.some(entry => entry.id === draft.clip && entry.registered &&
          entry.narrationHash === draft.narrationHash && !entry.support)))
        return Response.json({ error: "A clip changed or is already approved. Reload before bulk approval." }, { status: 409 });
      if (drafts.some(draft => !validateFaithfulBoard(draft.support, entries.find(entry => entry.id === draft.clip)!.text)))
        return Response.json({ error: "Whiteboard must quote the saved narration." }, { status: 422 });
      // Insert only: never overwrite an approval made concurrently by another admin.
      const { error } = await audioDb().from("grade12_classroom_board_support").upsert(
        drafts.map(draft => ({
          clip_id: draft.clip, narration_hash: draft.narrationHash, unit, section: skill,
          support: draft.support, reviewed_by: userId, reviewed_at: new Date().toISOString(),
        })), { onConflict: "clip_id,narration_hash", ignoreDuplicates: true },
      );
      if (error) return Response.json({ error: "Bulk approval could not be saved." }, { status: 503 });
      return Response.json({ ok: true, approved: drafts.length }, { headers });
    }
    const timingRequest = timingUpdate.safeParse(input);
    if (timingRequest.success) {
      const { clip, narrationHash, versionId, cueVersion, times, action } = timingRequest.data;
      const entry = entries.find(
        (item) => item.id === clip && item.narrationHash === narrationHash,
      );
      const timing = entry?.readingTiming;
      if (
        !entry?.version?.storage_path ||
        !timing ||
        timing.versionId !== versionId ||
        timing.cueVersion !== cueVersion
      )
        return Response.json(
          { error: "The recording or board changed. Reload saved narration." },
          { status: 409 },
        );
      const approved = action === "approve-timing";
      let duration = timing.duration;
      if (approved && validReadingTimes(times, timing.cues.length, duration, true)) {
        const bytes = await stored(entry.version.storage_path);
        if (
          !bytes ||
          bytes.byteLength !== entry.version.bytes ||
          (sheetsByVersion.has(versionId) && createHash("sha256").update(bytes).digest("hex") !==
            sheetsByVersion.get(versionId)?.audioSha256)
        )
          return Response.json(
            { error: "The approved MP3 could not be verified." },
            { status: 409 },
          );
        duration = Math.min(duration, inspectMp3(bytes).duration);
      }
      if (
        !validReadingTimes(times, timing.cues.length, duration, approved) ||
        new Set(timing.cues.map((cue) => cue.id)).size !== timing.cues.length
      )
        return Response.json(
          {
            error:
              "Enter times in narration order within the recording. Complete every cue before approval.",
          },
          { status: 400 },
        );
      const { error } = await audioDb()
        .from("grade12_classroom_board_support")
        .upsert(
          (approved ? [true, false] : [false]).map((published) => ({
            clip_id: clip,
            unit,
            section: skill,
            narration_hash: timingHash(clip, narrationHash, timing, published),
            // Older readers parse every row as board support before checking its key.
            support: {
              title: "Reading timing",
              notes: ["Reading timing record"],
              kind: "reading-timing",
              times,
            },
            reviewed_by: userId,
            reviewed_at: new Date().toISOString(),
          })),
          { onConflict: "clip_id,narration_hash" },
        );
      if (error) throw Error("The timing could not be saved.");
      return Response.json({ ok: true }, { headers });
    }
    const attempts: WhiteboardAttempt[] = [];
    const recordAttempt = (attempt: WhiteboardAttempt) => attempts.push(attempt);
    const benchmark = benchmarkBatch.safeParse(input);
    if (benchmark.success) {
      if (unit === 1 && skill === "reading" && !splitReading)
        return Response.json({ error: "Use split Reading clips." }, { status: 409 });
      const ids = benchmark.data.clips;
      if (![30, 40, 50, 75, 100].includes(ids.length) || new Set(ids).size !== ids.length)
        return Response.json({ error: "Choose an exact benchmark size with unique clips." }, { status: 400 });
      const selected = ids.map(id => entries.find(entry => entry.id === id && entry.registered && !entry.support && !("preparedDraft" in entry && entry.preparedDraft)));
      if (selected.some(entry => !entry))
        return Response.json({ error: "Benchmark requires saved clips without approved or prepared whiteboards." }, { status: 409 });
      const ready = selected.filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
      const started = Date.now();
      let limits: { modelId: string; inputTokenLimit: number; outputTokenLimit: number } | null = null;
      let metrics: import("./teaching-script-generation.server").WhiteboardBenchmarkMetrics | null = null;
      try {
        const { whiteboardBenchmarkModel, generateGrade12BoardBatch } = await import("./teaching-script-generation.server");
        limits = await whiteboardBenchmarkModel(request.signal);
        if (!limits) return Response.json({ error: "The existing GEMINI_API_KEY is required." }, { status: 503 });
        // Bounded experimental payload. No silent truncation of saved scripts.
        if (ready.some(entry => entry.text.length > 20000) || ready.reduce((sum, entry) => sum + entry.text.length, 0) > 200000)
          return Response.json({ error: "Benchmark narration exceeds the experimental input safety budget." }, { status: 413 });
        const boards = await generateGrade12BoardBatch(ready, skill, request.signal, unit, {
          maxOutputTokens: Math.min(limits.outputTokenLimit, 65000),
          onMetrics: value => { metrics = value; },
          onLimits: value => { limits = value; },
        }, recordAttempt);
        if (!boards) throw Error("Gemini unavailable");
        const drafts = boards.map(board => ({ clip: board.id, narrationHash: ready.find(entry => entry.id === board.id)!.narrationHash, support: board.support }));
        await persistGeneratedBoards(drafts, unit, skill, userId);
        return Response.json({ limits, metrics, attempts, requested: ids.length, valid: boards.length, durationMs: Date.now() - started, drafts }, { headers });
      } catch (error) {
        const limited = (error as { statusCode?: number })?.statusCode === 429;
        return Response.json({ error: whiteboardFailureReason(error),
          limits, metrics, attempts, requested: ids.length, valid: 0, durationMs: Date.now() - started }, { status: limited ? 429 : 422 });
      }
    }
    const batch = generateBatch.safeParse(input);
    if (batch.success) {
      if (unit === 1 && skill === "reading" && !splitReading)
        return Response.json({ error: "Use the prepared Reading cues in Teacher Setup." }, { status: 409 });
      if (new Set(batch.data.clips).size !== batch.data.clips.length)
        return Response.json({ error: "Duplicate clip IDs." }, { status: 400 });
      const selected = batch.data.clips.map(id => entries.find(item => item.id === id && item.registered));
      if (selected.some(entry => !entry))
        return Response.json({ error: "Save every clip before generating support." }, { status: 409 });
      const ready = selected.filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
      if (whiteboardBatchPlan(ready).ids.length !== ready.length)
        return Response.json({ error: "Batch exceeds the estimated narration budget. Resume with a smaller batch." }, { status: 413 });
      const saved = new Map<string, GeneratedBoard>();
      try {
        const { generateGrade12BoardBatch } = await import("./teaching-script-generation.server");
        const boards = await generateGrade12BoardBatch(ready, skill, request.signal, unit, undefined, recordAttempt, async completed => {
          const drafts = completed.map(board => ({
            clip: board.id, narrationHash: ready.find(entry => entry.id === board.id)!.narrationHash, support: board.support,
          }));
          await persistGeneratedBoards(drafts, unit, skill, userId);
          for (const draft of drafts) saved.set(draft.clip, draft);
        });
        if (!boards) return Response.json({ error: "Configure a server-side whiteboard provider and model." }, { status: 503 });
        const drafts = boards.map(board => ({
          clip: board.id, narrationHash: ready.find(entry => entry.id === board.id)!.narrationHash,
          support: board.support,
        }));
        const remaining = drafts.filter(draft => !saved.has(draft.clip));
        if (remaining.length) await persistGeneratedBoards(remaining, unit, skill, userId);
        return Response.json({ drafts, attempts }, { headers });
      } catch (error) {
        const limited = (error as { statusCode?: number })?.statusCode === 429;
        return Response.json({ error: whiteboardFailureReason(error) + ". Completed drafts are retained.", attempts, drafts: [...saved.values()] }, { status: limited ? 429 : 422 });
      }
    }
    const draft = generate.safeParse(input);
    if (draft.success) {
      if (unit === 1 && skill === "reading" && !splitReading)
        return Response.json(
          { error: "Use the prepared Reading cues in Teacher Setup." },
          { status: 409 },
        );
      const entry = entries.find((item) => item.id === draft.data.clip && item.registered);
      if (!entry)
        return Response.json(
          { error: "Save this clip before generating support." },
          { status: 409 },
        );
      try {
        const { generateGrade12BoardSupport } = await import("./teaching-script-generation.server");
        const support = await generateGrade12BoardSupport(entry.text, skill, request.signal, unit, recordAttempt);
        if (!support)
          return Response.json(
            { error: "Configure a server-side whiteboard provider and model." },
            { status: 503 },
          );
        await persistGeneratedBoards([{ clip: entry.id, narrationHash: entry.narrationHash, support }], unit, skill, userId);
        return Response.json({ narrationHash: entry.narrationHash, support, attempts }, { headers });
      } catch (error) {
        const limited = (error as { statusCode?: number })?.statusCode === 429;
        return Response.json(
          {
            error: whiteboardFailureReason(error), attempts,
          },
          { status: limited ? 429 : 422 },
        );
      }
    }
    const parsed = update.safeParse(input);
    if (!parsed.success) return Response.json({ error: "invalid_support" }, { status: 400 });
    const { clip, narrationHash, support } = parsed.data;
    const entry = entries.find((item) => item.id === clip && item.narrationHash === narrationHash);
    if (!entry)
      return Response.json(
        { error: "The narration changed. Reload the section before reviewing." },
        { status: 409 },
      );
    if (!entry.registered)
      return Response.json({ error: "Prepare Audio for this clip first." }, { status: 409 });
    if (!validateFaithfulBoard(support, entry.text))
      return Response.json({ error: "Whiteboard must quote the saved narration." }, { status: 422 });
    const { error } = await audioDb().from("grade12_classroom_board_support").upsert(
      {
        clip_id: clip,
        unit,
        section: skill,
        narration_hash: narrationHash,
        support,
        reviewed_by: userId,
        reviewed_at: new Date().toISOString(),
      },
      { onConflict: "clip_id,narration_hash" },
    );
    if (error) throw Error("The approved support notes could not be saved.");
    return Response.json({ ok: true }, { headers });
  } catch {
    return Response.json(
      { error: "Classroom support is unavailable. Check the Grade 12 support migration." },
      { status: 503 },
    );
  }
}
