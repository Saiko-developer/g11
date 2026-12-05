import { hasPreparedTeachingAudio } from "../classroom/grade12-reading-split";
import { createHash, randomUUID } from "node:crypto";
import { findAudioClip, usesTeachingScriptReview } from "./catalog.server";
import { inspectMp3 } from "./codec.server";
import { audioDb, upload, version } from "./store.server";
import { AUDIO_BUCKET, MAX_MP3_UPLOAD_BYTES } from "./types";

type ImportResult =
  { state: "ready"; script: string } | { state: "unavailable" | "active" | "changed" | "pending" };

const errorResponse = (error: string, status: number) => Response.json({ error }, { status });

export async function importLessonMp3(request: Request, clipId: string | null, userId: string) {
  if (!clipId || clipId.length > 150)
    return errorResponse("Choose a clip from the current audio catalog", 404);
  let clip;
  try {
    clip = await findAudioClip(clipId);
  } catch {
    return errorResponse("The audio catalog is temporarily unavailable", 503);
  }
  if (!clip) return errorResponse("Choose a clip from the current audio catalog", 404);

  if (usesTeachingScriptReview(clip)) {
    const { data, error } = await audioDb().from("classroom_script_drafts")
      .select("prepared_revision,revision,narration").eq("lesson_id", clip.lesson_id).maybeSingle();
    if (error || !hasPreparedTeachingAudio(clip, data))
      return errorResponse("Approve the script and choose Prepare Audio in Teaching Setup first.", 409);
  }

  const prepare = { p_clip: clip.id, p_hash: clip.script_hash, p_compiled_script: clip.text };
  const run = async (args = {}): Promise<ImportResult> => {
    const { data, error } = await audioDb().rpc("lesson_mp3_import", { ...prepare, ...args });
    if (error || !data) {
      if (["PGRST202", "42883"].includes(error?.code ?? ""))
        throw Error("MP3 upload requires Audio Manager migration 0030.");
      throw Error(
        "Could not verify the lesson audio upload. Refresh Audio Manager before retrying.",
      );
    }
    return data as ImportResult;
  };

  const conflict = (result: ImportResult) =>
    errorResponse(
      result.state === "active"
        ? "This clip already has an audio version in the queue or in review."
        : result.state === "changed"
          ? "The clip script changed. Reopen Upload MP3 and compare against the latest script."
          : "This clip is unavailable. Refresh Audio Manager and check its catalog registration.",
      409,
    );

  let uploaded: { id: string; path: string } | undefined;
  try {
    const current = await run();
    if (current.state !== "ready") return conflict(current);
    const fingerprint = createHash("sha256").update(current.script, "utf8").digest("hex");
    if (request.method === "GET") {
      return Response.json(
        { script: current.script, fingerprint },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }
    if (request.headers.get("x-audio-script-reviewed") !== fingerprint)
      return conflict({ state: "changed" });

    if (request.headers.get("content-type") !== "audio/mpeg" || !request.body)
      return errorResponse("Choose an MP3 audio file", 415);
    if (Number(request.headers.get("content-length")) > MAX_MP3_UPLOAD_BYTES)
      return errorResponse("MP3 uploads can be up to 8 MB", 413);

    let size = 0,
      tooLarge = false;
    const stream = request.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          size += chunk.byteLength;
          if (size > MAX_MP3_UPLOAD_BYTES) {
            tooLarge = true;
            throw Error("MP3 upload exceeds the limit");
          }
          controller.enqueue(chunk);
        },
      }),
    );
    const body = await new Response(stream).arrayBuffer().catch(() => null);
    if (tooLarge) return errorResponse("MP3 uploads can be up to 8 MB", 413);
    if (!body) return errorResponse("Could not read the MP3 upload", 400);
    const bytes = new Uint8Array(body);
    let media: ReturnType<typeof inspectMp3>;
    try {
      media = inspectMp3(bytes);
    } catch {
      return errorResponse("Choose a valid, complete MP3 recording", 400);
    }

    const id = randomUUID();
    const path = `grade-${clip.grade}/unit-${String(clip.unit).padStart(2, "0")}/${clip.section}/${id}/audio.mp3`;
    uploaded = { id, path };
    await upload(path, bytes, "audio/mpeg");
    const result = await run({
      p_reviewed_script: current.script,
      p_version: id,
      p_user: userId,
      p_bytes: media.bytes,
      p_duration: media.duration,
    });
    if (result.state === "pending") return Response.json({ versionId: id }, { status: 201 });
    await audioDb().storage.from(AUDIO_BUCKET).remove([path]);
    return conflict(result);
  } catch (error) {
    if (uploaded) {
      // An interrupted request can still commit. Keep the object if the outcome is uncertain.
      const saved = await version(uploaded.id).catch(() => undefined);
      if (saved?.storage_path === uploaded.path)
        return Response.json({ versionId: uploaded.id }, { status: 201 });
    }
    return errorResponse(error instanceof Error ? error.message : "MP3 upload failed", 503);
  }
}
