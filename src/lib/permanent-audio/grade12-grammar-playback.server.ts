import { createHash, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { withAiCredit } from "@/lib/ai-credit.server";
import { generateSpeech } from "@/lib/ttsGenerate.server";
import { grammarSupportCues, normaliseGrammarExample, readVerifiedGrammarCues } from "@/lib/grammarSpeechNote";
import { correctedGrammarRecording } from "./grade12-grammar-approved-routing";
import { chunkScript } from "@/lib/grammarSpeechChunks";
import { audioCatalog } from "./catalog.server";
import { inspectMp3 } from "./codec.server";
import { audioDb, rpc, stored, upload, version } from "./store.server";
import {
  generateVoxCloudAudio,
  uploadVoxReference,
  VoxCloudError,
  VoxCloudLengthError,
} from "./vox-cloud-api.server";
import { decodeVoxAudio, encodeVoxAudio, pitchPreservingSpeed } from "./vox-cloud-audio.server";
import {
  readVoxReference,
  resolveVoxCloudLimit,
  voxCloudConfigured,
  voxCloudProfile,
} from "./vox-cloud-profile.server";
import {
  splitVoxCloudPart,
  voxCloudNeedsShorterPart,
  voxCloudScriptParts,
  type VoxCloudPart,
} from "./vox-cloud-script";

function withNote(response: Response, script: string, source: string, timeline?: string) {
  const headers = new Headers(response.headers);
  headers.set("X-Lesson-Support", encodeURIComponent(JSON.stringify(grammarSupportCues(script))));
  if (timeline) headers.set("X-Lesson-Timeline", timeline);
  headers.set("X-Lesson-Audio", source);
  headers.set("Cache-Control", "private, no-store");
  return new Response(response.body, { status: response.status, headers });
}

const mp3 = (bytes: Uint8Array) =>
  new Response(new Uint8Array(bytes).buffer, { headers: { "Content-Type": "audio/mpeg" } });

async function cachedMp3(path: string) {
  try {
    const bytes = await stored(path);
    if (bytes) inspectMp3(bytes);
    return bytes;
  } catch {
    return null;
  }
}

/** A reviewed cue sheet can sit beside an existing recording without modifying it. */
async function approvedGrammarTimeline(path: string, versionId: string, duration: number, script: string) {
  try {
    const bytes = await stored(path + ".notes.json");
    if (!bytes || bytes.length > 16_384) return;
    const document = JSON.parse(new TextDecoder().decode(bytes));
    if (document?.versionId !== versionId || typeof document.duration !== "number" ||
        Math.abs(document.duration - duration) > 0.25) return;
    const cues = readVerifiedGrammarCues(document.cues, duration);
    if (!cues.length) return;
    const reference = normaliseGrammarExample(script);
    if (cues.some(({ sentence }) => sentence && !reference.includes(normaliseGrammarExample(sentence)))) return;
    const header = encodeURIComponent(JSON.stringify({ duration, cues }));
    if (header.length <= 6000) return header;
  } catch {
    // Playback remains available if the optional cue sheet cannot be loaded.
  }
}

export async function grade12GrammarPlayback(
  request: Request,
  owner: string,
  selection: { lessonId: string; index: number },
): Promise<Response> {
  const { lessonId, index } = selection;
  const catalog = await audioCatalog();
  const clip = catalog.find(
    (item) =>
      item.source === "grade12-grammar" &&
      item.lesson_id === lessonId &&
      item.segment_order === index + 1,
  );
  if (!clip) return new Response(null, { status: 404 });
  let script = clip.text;
  try {
    const { data: row, error } = await audioDb()
      .from("lesson_mp3_catalog")
      .select("approved_version,removed_from_lesson")
      .eq("id", clip.id)
      .maybeSingle();
    if (error) throw error;
    if (row?.removed_from_lesson)
      return new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
    if (row?.approved_version) {
      const corrected = correctedGrammarRecording(lessonId, index, row.approved_version);
      const source = corrected
        ? catalog.find(
            (item) =>
              item.source === "grade12-grammar" &&
              item.lesson_id === corrected.lessonId &&
              item.segment_order === 1,
          )
        : clip;
      const approved = await version(corrected?.recording ?? row.approved_version);
      if (
        approved?.status === "approved" &&
        source &&
        approved.clip_id === source.id &&
        approved.script_hash === source.script_hash &&
        !approved.audio_deleted_at
      ) {
        const recordedScript = approved.script_text?.trim();
        if (corrected && !recordedScript)
          return Response.json({ error: "approved_recording_unavailable" }, { status: 503 });
        script = recordedScript || script;
        if (approved.storage_path) {
          const bytes = await cachedMp3(approved.storage_path);
          if (bytes) {
            const timeline = approved.duration
              ? await approvedGrammarTimeline(approved.storage_path, approved.id, approved.duration, script)
              : undefined;
            return withNote(mp3(bytes), script, "approved-mp3", timeline);
          }
        }
      }
      if (corrected)
        return Response.json({ error: "approved_recording_unavailable" }, { status: 503 });
    }
  } catch {
    // A catalog error does not establish that an approved recording is missing.
    return Response.json({ error: "audio_library_unavailable" }, { status: 503 });
  }

  const cloud = await renderVoxFallback(owner, script, request.signal).catch(() => null);
  if (cloud) return withNote(mp3(cloud), script, "voxcpm2-cloud");
  if (request.signal.aborted) return new Response(null, { status: 499 });
  const gemini = await withAiCredit(request, "speech", async () => {
    if (script.length <= 3500)
      return generateSpeech({ text: script, provider: "gemini", signal: request.signal });
    const parts = chunkScript(script, 3500);
    const rendered: { samples: Int16Array; sentenceEnd: boolean }[] = [];
    let rate = 0;
    for (const text of parts) {
      const audio = await generateSpeech({ text, provider: "gemini", signal: request.signal });
      if (!audio.ok) return audio;
      const decoded = decodeVoxAudio(new Uint8Array(await audio.arrayBuffer()));
      if (rate && rate !== decoded.rate) return new Response(null, { status: 503 });
      rate = decoded.rate;
      rendered.push({ samples: decoded.pcm, sentenceEnd: true });
    }
    return mp3(encodeVoxAudio(rendered, rate, 450));
  }).catch(() => new Response(null, { status: 503 }));
  return gemini.ok ? withNote(gemini, script, "gemini") : gemini;
}

async function renderVoxFallback(owner: string, text: string, signal: AbortSignal) {
  const { data, error } = await audioDb()
    .from("lesson_mp3_control")
    .select("vox_cloud_settings")
    .eq("id", 1)
    .maybeSingle();
  if (error || !voxCloudConfigured(data?.vox_cloud_settings)) return null;
  const settings = data!.vox_cloud_settings;
  const profile = voxCloudProfile(settings);
  const parts = voxCloudScriptParts(text);
  const hash = createHash("sha256")
    .update(JSON.stringify([1, parts, profile]))
    .digest("hex");
  const path = `grade12-playback/${hash}.mp3`;
  const existing = await cachedMp3(path);
  if (existing) return existing;

  // Use the existing interactive lease to share concurrency and the daily
  // submission counter with Tutor and the Audio Manager's batch worker.
  const id = randomUUID();
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(110_000)]);
  const began = Date.now();
  let lease: string | undefined;
  let success = false;
  let backoff = 0;
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      deadline.throwIfAborted();
      const result = await rpc<{ state: string; token?: string }>("tutor_vox_claim", {
        p_id: id,
        p_owner: owner,
        p_reply: id,
        p_resume: false,
      });
      if (result.state === "claimed") {
        lease = result.token;
        break;
      }
      if (result.state !== "queued" && result.state !== "running") break;
      if (attempt < 4) await delay(1500, undefined, { signal: deadline });
    }
    if (!lease) return null;
    const duplicate = await cachedMp3(path);
    if (duplicate) {
      success = true;
      return duplicate;
    }
    const sample =
      profile.referenceEnabled && profile.reference
        ? await readVoxReference(profile.reference)
        : null;
    const reference = sample
      ? await uploadVoxReference(sample.bytes, sample.format, deadline)
      : null;
    const daily = resolveVoxCloudLimit(settings);
    const rendered: { samples: Int16Array; sentenceEnd: boolean }[] = [];
    let rate = 0;
    const render = async (part: VoxCloudPart, depth = 0): Promise<void> => {
      const split = async () => {
        const halves = depth < 5 && splitVoxCloudPart(part);
        if (!halves) throw Error("VoxCPM2 could not split this grammar narration.");
        for (const half of halves) await render(half, depth + 1);
      };
      if (voxCloudNeedsShorterPart(part)) return split();
      deadline.throwIfAborted();
      if (
        !(await rpc<boolean>("tutor_vox_reserve", {
          p_id: id,
          p_token: lease,
          p_daily: daily,
          p_user_daily:
            settings.unlimitedTesting === true ? null : Number(settings.tutorDailyPerUser ?? 12),
          p_retry: false,
        }))
      )
        throw Error("VoxCPM2 lease or quota is unavailable.");
      try {
        const bytes = await generateVoxCloudAudio(
          part.text,
          profile.instruction,
          reference,
          deadline,
        );
        const decoded = decodeVoxAudio(bytes);
        if (rate && rate !== decoded.rate) throw Error("Inconsistent VoxCPM2 sample rate.");
        rate = decoded.rate;
        rendered.push({
          samples: pitchPreservingSpeed(decoded.pcm, rate, profile.speed),
          sentenceEnd: part.sentenceEnd,
        });
      } catch (failure) {
        if (failure instanceof VoxCloudLengthError) return split();
        throw failure;
      }
    };
    for (const part of parts) await render(part);
    const bytes = encodeVoxAudio(rendered, rate, profile.pauseMs);
    await upload(path, bytes, "audio/mpeg").catch(() => {});
    success = true;
    return bytes;
  } catch (failure) {
    if (failure instanceof VoxCloudError) backoff = failure.backoff;
    return null;
  } finally {
    if (lease) {
      await rpc("tutor_vox_finish", {
        p_id: id,
        p_token: lease,
        p_success: success,
        p_backoff: backoff,
        p_elapsed: Date.now() - began,
        p_safe_retry: false,
      }).catch(() => {});
    } else {
      await audioDb()
        .from("tutor_vox_jobs")
        .update({ state: "cancelled" })
        .eq("id", id)
        .eq("owner_id", owner)
        .eq("state", "queued");
    }
  }
}
