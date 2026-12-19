import { grade12ReadingSplitLesson } from "./grade12-reading-split";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { requireUser } from "@/lib/api-guard.server";
import { audioDb } from "@/lib/permanent-audio/store.server";
import { classroomAdmin } from "./db.server";
import { grade12Draft, grade12Publication, orderedClips } from "./grade12-review.server";
import type { TextbookUnitNumber } from "@/data/grade12/textbookUnits";
import { getUnitLesson } from "./unit-course";
import { lessonClipCount, type ReadingLesson } from "./types";
import {
  canGenerateTeachingScript,
  canDraftSupplementalTeachingClips,
  GENERATED_TEACHING_SKILLS,
  GEMINI_TEACHING_CLIP_MAX,
  isValidTeachingClip,
  TEACHING_CLIP_MAX,
  TEACHING_SCRIPT_BATCH_SIZE, TEACHING_MODEL_CHOICES,
  type TeachingScriptState,
} from "./teaching-script";

const input = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("generate"),
    revision: z.uuid().nullable(),
    indexes: z.array(z.number().int().nonnegative()).min(1).max(TEACHING_SCRIPT_BATCH_SIZE),
  }),
  z.object({
    action: z.literal("save"),
    revision: z.uuid().nullable(),
    clips: z
      .array(
        z.object({
          index: z.number().int().nonnegative(),
          text: z.string().trim().max(TEACHING_CLIP_MAX),
        }),
      )
      .min(1)
      .max(1000),
  }),
  z.object({ action: z.enum(["approve", "prepare", "publish"]), revision: z.uuid() }),
]);

type WorkingCopy = {
  revision: string;
  narration: string[];
  reviewed_revision: string | null;
  reviewed_by: string | null;
  prepared_revision: string | null;
};
function error(message: string, status: number) {
  return Response.json({ error: message }, { status });
}
const draftFields = "revision,narration,reviewed_revision,reviewed_by,prepared_revision";
const changed = () => error("This draft changed. Reload it before continuing.", 409);
const unavailable = () =>
  error("Teaching script storage is unavailable. Check migrations 0035 and 0036.", 503);
const fingerprint = (lesson: ReadingLesson, narration: string[]) =>
  createHash("sha256")
    .update(JSON.stringify([lesson, narration]))
    .digest("hex");
async function state(lesson: ReadingLesson, draft: WorkingCopy | null, narration: string[]) {
  const awaitingSplitSave = lesson === grade12ReadingSplitLesson && draft?.narration.length !== narration.length;
  const publication = await grade12Publication(lesson);
  return Response.json(
    {
      revision: draft?.revision ?? null,
      narration,
      reviewed: !awaitingSplitSave && Boolean(draft?.reviewed_by && draft.reviewed_revision === draft.revision),
      prepared: !awaitingSplitSave && Boolean(draft?.revision && draft.prepared_revision === draft.revision),
      ...(awaitingSplitSave && { awaitingSplitSave: true }),
      published: publication?.hash === fingerprint(lesson, narration),
    } satisfies TeachingScriptState,
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function teachingScriptRequest(request: Request) {
  const auth = await requireUser(request, { enforceAccountStatus: true });
  if (auth instanceof Response) return auth;
  if (new URL(request.url).searchParams.get("mode") === "lesson-director") {
    const { reviewLessonDirector }=await import("./chalk-engine/lesson-director.server");
    return reviewLessonDirector(request,auth.userId);
  }
  if (new URL(request.url).searchParams.get("mode") === "chalk-scene") {
    const { reviewChalk }=await import("./chalk-engine/review.server");
    return reviewChalk(request,auth.userId);
  }
  if (new URL(request.url).searchParams.get("mode") === "board-support") {
    const { grade12SupportReview } = await import("./grade12-board.server");
    return grade12SupportReview(request, auth.userId);
  }
  if (!(await classroomAdmin(request))) return error("Admin access required.", 403);
  const params = new URL(request.url).searchParams;
  const skill = z.enum(GENERATED_TEACHING_SKILLS).safeParse(params.get("skill"));
  const grade = Number(params.get("grade"));
  const unit = Number(params.get("unit"));
  if (params.get("mode") === "supplemental-draft") {
    if (!skill.success || !canDraftSupplementalTeachingClips(grade, unit, skill.data))
      return error("Section unavailable.", 404);
    if (request.method !== "POST") return error("Method unavailable.", 405);
    const raw = await request.text();
    if (raw.length > 48000) return error("Draft request too large.", 413);
    const body = z
      .object({
        focus: z.string().trim().max(240),
        revise: z.string().trim().min(1).max(GEMINI_TEACHING_CLIP_MAX).optional(),
        batchOffset: z.number().int().min(0).max(1000).optional(),
        preferFallback: z.boolean().optional(),
        modelChoice: z.enum(TEACHING_MODEL_CHOICES).optional(),
        pasted: z.object({ source: z.string().trim().min(1).max(20000), kind: z.enum(["passage", "exercise", "explanation"]), reference: z.string().trim().max(4000).default("") }).optional(),
      })
      .safeParse(await new Response(raw).json().catch(() => null));
    if (!body.success) return error("Invalid textbook portion.", 400);
    try {
      const { grade12BoardSection } = await import("./grade12-board.server");
      const { generateSupplementalTeachingClips, generatePastedTeachingClips } =
        await import("./teaching-script-generation.server");
      const section = skill.data;
      const priorUnits = Array.from(
        { length: Math.min(3, unit - 1) },
        (_, i) => Math.min(3, unit - 1) - i,
      );
      const isExerciseBatch = body.data.batchOffset !== undefined && !body.data.revise && /^(?:comprehension\s+)?exercise\s*[a-z]\s*$/i.test(body.data.focus);
      const examples = body.data.pasted ? [] : isExerciseBatch ? [{ unit, clips: ["ကဲ မေးခွန်းကို အရင်ဖတ်ကြည့်ပါ။ မေးခွန်းက ဘာကို သိချင်တာလဲဆိုတာ စဉ်းစားပြီး ကိုယ်တိုင် ဖြေကြည့်ပါ။"] }] : (
        await Promise.all(
          priorUnits.map(async (priorUnit) => {
            const saved = (await grade12BoardSection(priorUnit, section, true)).filter(
              ({ registered, text }) => registered && /[\u1000-\u109f]/u.test(text),
            );
            return {
              unit: priorUnit,
              clips: saved.slice(0, 2).map(({ text }) => text.slice(0, 4300)),
            };
          }),
        )
      ).filter(({ clips }) => clips.length);
      const result = body.data.pasted ? await generatePastedTeachingClips(body.data.pasted.source, body.data.pasted.kind, body.data.batchOffset ?? 0, body.data.pasted.reference, request.signal, body.data.modelChoice, body.data.revise) : await generateSupplementalTeachingClips(
        unit as TextbookUnitNumber,
        section,
        body.data.focus,
        examples,
        request.signal,
        body.data.revise,
        body.data.batchOffset,
        body.data.preferFallback,
        body.data.modelChoice,
      );
      if (result.reason === "missing_reference")
        return error(
          "Save a teaching script for this section in an earlier Grade 12 unit first.",
          409,
        );
      if (result.reason === "missing_gemini")
        return error("The selected teaching provider is not configured.", 503);
      if (result.reason === "invalid_focus") return error("Invalid textbook portion or pasted text. Use a smaller source with clear question numbering.", 400);
      if (result.reason === "invalid_output")
        return error(
          "The selected provider returned incomplete narration, mismatched textbook questions or unsupported punctuation. Try a smaller textbook portion.",
          422,
        );
      return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
    } catch (err) {
      const failure = err as { statusCode?: number; name?: string; cause?: { statusCode?: number; name?: string } };
      const status = failure?.statusCode ?? failure?.cause?.statusCode;
      const name = failure?.name ?? "";
      // Log only classification, never the provider body, prompts or credentials.
      console.warn("[teacher-script] draft generation failed", { status: status ?? null, name });
      if (status === 429) return error("Selected teaching provider quota or rate limit reached.", 429);
      if (status === 401 || status === 403) return error("Selected provider denied API credentials or model access.", 424);
      if (status === 404) return error("Selected teaching model is unavailable. Check the configured model and API access.", 424);
      if (status === 400 || status === 422) return error("Selected provider rejected the teaching generation request.", 424);
      if (status === 402) return error("Gemini billing or credits are unavailable.", 424);
      if (name === "TimeoutError" || name === "AbortError" || failure?.cause?.name === "TimeoutError")
        return error("Teaching generation timed out or was cancelled. Try a smaller textbook portion.", 408);
      if (/NoObjectGenerated|NoOutputGenerated|JSONParse|TypeValidation/i.test(name))
        return error("Selected provider returned incomplete or invalid structured narration. No clips were saved.", 422);
      if (status && status >= 500)
        return Response.json(
          { error: "Teaching provider unavailable (HTTP " + status + "). No clips were saved by this request.", state: "retryable" },
          { status: 429, headers: { "Retry-After": "60", "Cache-Control": "private, no-store" } },
        );
      return error("Teaching draft failed (" + (["Error", "TypeError", "FetchError"].includes(name) ? name : "unexpected error") + "). Check server logs for the classified failure.", 424);
    }
  }
  if (!skill.success || !canGenerateTeachingScript(grade, unit, skill.data))
    return error("Section unavailable.", 404);
  const lesson = skill.data === "reading" ? grade12ReadingSplitLesson : getUnitLesson(grade, unit, skill.data)!;
  const db = audioDb();
  const drafts = () => db.from("classroom_script_drafts");
  try {
    const { data, error: readError } = await drafts()
      .select(draftFields)
      .eq("lesson_id", lesson.id)
      .maybeSingle();
    if (readError) return unavailable();
    const draft = data as WorkingCopy | null;
    const splitDraftPending = lesson === grade12ReadingSplitLesson && draft?.narration.length !== lessonClipCount(lesson);
    const narration = splitDraftPending ? lesson.authoredNarration! : draft?.narration ?? (await grade12Draft(lesson)).narration;
    if (narration.length !== lessonClipCount(lesson)) return unavailable();
    if (request.method === "GET") return await state(lesson, draft, narration);

    const raw = await request.text();
    if (raw.length > 900000) return error("Script draft too large.", 413);
    const action = input.safeParse(JSON.parse(raw || "null"));
    if (!action.success) return error("Invalid teaching script request.", 400);
    const body = action.data;
    if ((draft?.revision ?? null) !== body.revision) return changed();

    if (body.action === "generate") {
      const { indexes } = body;
      if (
        new Set(indexes).size !== indexes.length ||
        indexes.some((index) => index >= narration.length)
      )
        return error("Invalid narration clip selection.", 400);
      try {
        const { generateTeachingClips } = await import("./teaching-script-generation.server");
        const result = await generateTeachingClips(skill.data, narration, indexes, request.signal);
        if (result.reason === "missing_gemini")
          return error("The existing GEMINI_API_KEY is required.", 503);
        if (result.reason === "invalid_output")
          return error(
            "The selected provider returned incomplete narration or unsupported punctuation. Try generating this selection again.",
            422,
          );
        return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
      } catch (err) {
        const status = (err as { statusCode?: number })?.statusCode;
        if (status === 429)
          return error("Gemini is rate limited. Wait before generating again.", 429);
        if (status === 401 || status === 403)
          return error("Gemini rejected the configured API credentials.", 424);
        if (status && status >= 500)
          return Response.json(
            { error: "Gemini is busy right now (high demand). Nothing was saved — please wait a minute and try again.", state: "retryable" },
            { status: 429, headers: { "Retry-After": "60", "Cache-Control": "private, no-store" } },
          );
        return error(
          "Gemini could not finish this draft. Try again after checking provider availability.",
          424,
        );
      }
    }

    if (body.action === "save") {
      const edits = new Map(body.clips.map(({ index, text }) => [index, text]));
      if (
        edits.size !== body.clips.length ||
        body.clips.some(
          ({ index, text }) => index >= narration.length || !isValidTeachingClip(text),
        )
      )
        return error(
          "Enter complete narration without colons, quotes, brackets, slashes or hyphens.",
          400,
        );
      const next = narration.map((text, index) => {
        const edited = edits.get(index);
        return edited === undefined || edited === text.trim() ? text : edited;
      });
      if (draft && !splitDraftPending && next.every((text, i) => text === narration[i]))
        return await state(lesson, draft, narration);
      const values = {
        revision: randomUUID(),
        narration: next,
        saved_by: auth.userId,
        saved_at: new Date().toISOString(),
      };
      const write = draft
        ? drafts().update(values).eq("lesson_id", lesson.id).eq("revision", draft.revision)
        : drafts().insert({ lesson_id: lesson.id, ...values });
      const { data: saved, error: writeError } = await write.select(draftFields).maybeSingle();
      if (writeError?.code === "23505" || (!writeError && !saved)) return changed();
      if (writeError || !saved) return unavailable();
      return await state(lesson, saved as WorkingCopy, next);
    }

    if (!draft || splitDraftPending || !narration.every(isValidTeachingClip))
      return error("Save and check every narration clip first.", 409);
    if (body.action === "approve") {
      const { data: approved, error: approveError } = await drafts()
        .update({
          reviewed_revision: draft.revision,
          reviewed_narration: narration,
          reviewed_by: auth.userId,
          reviewed_at: new Date().toISOString(),
        })
        .eq("lesson_id", lesson.id)
        .eq("revision", draft.revision)
        .select(draftFields)
        .maybeSingle();
      if (approveError) return unavailable();
      if (!approved) return changed();
      return await state(lesson, approved as WorkingCopy, narration);
    }

    if (draft.reviewed_revision !== draft.revision || !draft.reviewed_by)
      return error("Approve the reviewed script first.", 409);
    const clips = await orderedClips(lesson);
    if (clips.length !== narration.length) return unavailable();
    if (body.action === "prepare") {
      const { error: registerError } = await db.from("lesson_mp3_catalog").upsert(
        clips.map(
          ({
            id,
            grade,
            unit,
            lesson_id,
            section,
            segment_id,
            segment_order,
            script_hash,
            script_version,
          }) => ({
            id,
            grade,
            unit,
            lesson_id,
            section,
            segment_id,
            segment_order,
            script_hash,
            script_version,
          }),
        ),
        { onConflict: "id", ignoreDuplicates: true },
      );
      if (registerError) return unavailable();
    }
    if (body.action === "publish" && lesson === grade12ReadingSplitLesson) {
      const { grade12BoardSection } = await import("./grade12-board.server");
      const reviewed = await grade12BoardSection(1, "reading", true, true);
      if (reviewed.length !== narration.length || reviewed.some((entry, index) =>
        !entry.support || entry.text !== narration[index] || entry.id !== clips[index].id
      )) return error("Review the whiteboard support for all split clips before publishing.", 409);
    }
    const { data: result, error: syncError } = await db.rpc("classroom_teaching_audio", {
      p_lesson: lesson.id,
      p_revision: draft.revision,
      p_version: lesson.version,
      p_hash: fingerprint(lesson, narration),
      p_clips: clips.map(({ id, text }) => ({ id, original: text })),
      p_publish: body.action === "publish",
    });
    if (syncError?.code === "PT409") return error(syncError.message, 409);
    if (syncError || !result) return unavailable();
    if (result.reason === "audio_required")
      return error(
        `Approve matching audio in Audio Manager. ${result.missing} clips still need approved recordings.`,
        409,
      );
    if (result.reason === "prepare_required")
      return error("Prepare Audio for this approved script first.", 409);
    if (!result.ok) return changed();
    return await state(lesson, { ...draft, prepared_revision: draft.revision }, narration);
  } catch (err) {
    if (err instanceof SyntaxError) return error("Invalid teaching script request.", 400);
    return unavailable();
  }
}
