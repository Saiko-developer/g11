import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { liveTutorNarration, type LiveAttempt } from "./live-narration.server";
import { audioDb, rpc, stored, upload } from "@/lib/permanent-audio/store.server";
import {
  generateVoxCloudAudio,
  uploadVoxReference,
  voxReferenceAvailable,
  VoxCloudError,
  VoxCloudLengthError,
} from "@/lib/permanent-audio/vox-cloud-api.server";
import {
  decodeVoxAudio,
  encodeVoxAudio,
  pitchPreservingSpeed,
  voxVoiceAnchor,
  voxVoicedSeconds,
} from "@/lib/permanent-audio/vox-cloud-audio.server";
import {
  readVoxReference,
  voxCloudConfigured,
  voxCloudProfile,
  resolveVoxCloudLimit,
} from "@/lib/permanent-audio/vox-cloud-profile.server";
import { VOX_CLOUD_DEFAULTS } from "@/lib/permanent-audio/vox-cloud-settings";
import { splitVoxCloudPart } from "@/lib/permanent-audio/vox-cloud-script";
import {
  parseTutorReply,
  tutorChunkExamples,
  tutorSpokenScenes,
  tutorSpeechChunks,
  type TutorVoiceTicket,
  type TutorVoiceUnavailableReason,
} from "./adaptive";

const secret = () => process.env.TUTOR_VOX_SIGNING_KEY;
function allowedForPilot(owner: string) {
  const allowed = process.env.TUTOR_VOX_ALLOWED_USER_IDS?.split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return !allowed?.length || allowed.includes(owner);
}

const sign = (value: string) => createHmac("sha256", secret()!).update(value).digest("base64url");
const ticketSchema = z.object({
  owner: z.string().uuid(),
  reply: z.string().uuid(),
  index: z.number().int().nonnegative(),
  exp: z.number(),
  text: z.string().min(1).max(680),
  sentenceEnd: z.boolean(),
  profileKey: z.string(),
  steady: z.literal(true).optional(),
  popup: z.literal(true).optional(),
  anchor: z
    .object({
      file: z.string().regex(/^[\w-]{43}$/),
      units: z.number().min(0),
      myanmarShare: z.number().min(0).max(1),
    })
    .optional(),
});
export const tutorControls = z.object({
  tutorEnabled: z.boolean(),
  unlimitedTesting: z.boolean(),
  dailyRequestLimit: z.number().int().min(1).max(10000),
  tutorDailyPerUser: z.number().int().min(1).max(1000),
});

export async function voiceSettings() {
  const { data, error } = await audioDb()
    .from("lesson_mp3_control")
    .select("vox_cloud_settings,vox_tutor_streak")
    .eq("id", 1)
    .single();
  if (error) throw Error("VoxCPM2 settings unavailable.");
  return data.vox_cloud_settings as Record<string, unknown>;
}

function tutorEnabled(settings: Record<string, unknown>) {
  return (
    voxCloudConfigured(settings) && settings.tutorEnabled === true && (secret()?.length ?? 0) >= 32
  );
}
// Approved Audio Manager reference, content-addressed and pinned for conversational speech.
// Keep the original profile/cache identity when the stored profile already matches.
const masterVoice = (settings: unknown) => voxCloudProfile({ ...(settings as object),
  instruction: VOX_CLOUD_DEFAULTS.instruction, speed: 1, pauseMs: 500, referenceEnabled: true,
  reference: "669dda5cfc48c9d59fe10e3bfa0db423bd0b9e465d3ca6e73a6858536002e819",
});
const profileKey = (settings: unknown, popup = false) =>
  sign(JSON.stringify([popup ? "popup-quality-v3" : "tutor-v1", masterVoice(settings)]));

// The reference is immutable (content-addressed). Reuse local bytes in a warm
// worker, never assume a remote Gradio temporary file survives across jobs.
let cachedPopupReference: { id: string; expires: number; sample: Awaited<ReturnType<typeof readVoxReference>> } | undefined;
async function popupReference(id: string) {
  if (cachedPopupReference?.id === id && cachedPopupReference.expires > Date.now()) return cachedPopupReference.sample;
  const sample = await readVoxReference(id);
  cachedPopupReference = { id, sample, expires: Date.now() + 5 * 60 * 1000 };
  return sample;
}

// Cache the provider's temporary file handle only in the warm server worker.
 // Validate it before reuse; never fall back to an unreferenced voice.
let popupRemoteReference: { id: string; reference: Awaited<ReturnType<typeof uploadVoxReference>>; expires: number; verifiedAt: number } | undefined;
async function uploadPopupReference(id: string, sample: Awaited<ReturnType<typeof readVoxReference>>, deadline: AbortSignal) {
  const existing = popupRemoteReference;
  if (existing?.id === id && existing.expires > Date.now()) {
    // A recently uploaded or successfully used immutable reference does not
    // need another network probe between consecutive clips.
    if (Date.now() - existing.verifiedAt < 30000) return existing.reference;
    if (await voxReferenceAvailable(existing.reference, AbortSignal.any([deadline, AbortSignal.timeout(2000)]))) {
      existing.verifiedAt = Date.now();
      return existing.reference;
    }
  }
  const reference = await uploadVoxReference(sample.bytes, sample.format, AbortSignal.any([deadline, AbortSignal.timeout(30000)]));
  popupRemoteReference = { id, reference, expires: Date.now() + 120000, verifiedAt: Date.now() };
  return reference;
}

function speechShape(text: string) {
  const myanmar = (text.match(/[က-အ]/gu) ?? []).length;
  const units = myanmar + 2 * (text.match(/[A-Za-z0-9]+/g) ?? []).length;
  return { units, myanmarShare: units ? myanmar / units : 0 };
}

function steadyFile(key: string, part: { text: string; sentenceEnd: boolean }, anchor?: string) {
  return sign(JSON.stringify([key, part.text, part.sentenceEnd, "steady-v1", anchor ?? null]));
}

export async function issueTutorVoiceTicket(
  owner: string,
  raw: string,
  recovered?: string,
  identity?: { id: string; exp: number },
  popupScenes?: { oral: string; board: string }[],
  popupSettings?: Record<string, unknown>,
): Promise<{ ticket: TutorVoiceTicket } | { reason: TutorVoiceUnavailableReason }> {
  if ((secret()?.length ?? 0) < 32) return { reason: "unconfigured" };
  if (!allowedForPilot(owner)) return { reason: "restricted" };
  const settings = popupScenes && popupSettings ? popupSettings : await voiceSettings();
  if (!tutorEnabled(settings)) return { reason: "unconfigured" };
  const id = identity?.id ?? randomUUID();
  const exp = identity?.exp ?? Date.now() + 24 * 60 * 60 * 1000;
  const key = profileKey(settings, !!popupScenes);
  const reply = parseTutorReply(raw);
  const scenes = popupScenes ?? tutorSpokenScenes(reply, recovered);
  const legacyNote = /<ui_display\s*>/i.test(raw);
  const chunks = tutorSpeechChunks(scenes, !!popupScenes);
  if (
    scenes.some(
      (scene, index) =>
        (scene.board || recovered !== undefined) && !chunks.some((chunk) => chunk.scene === index),
    )
  )
    return { reason: "textOnly" };
  const first = chunks[0];
  const anchor =
    !popupScenes && first && chunks.length > 1
      ? { file: steadyFile(key, first), ...speechShape(first.text) }
      : undefined;
  return chunks.length
    ? {
        ticket: {
          id,
          teacherNarration: true,
          chunks: chunks.map(({ scene, ...part }, index) => {
            const data = Buffer.from(
              JSON.stringify({
                ...part,
                owner,
                reply: id,
                index,
                exp,
                profileKey: key,
                steady: true,
                ...(popupScenes ? { popup: true } : {}),
                anchor: index ? anchor : undefined,
              }),
            ).toString("base64url");
            const examples = tutorChunkExamples(part.text).filter(
              (example) =>
                legacyNote || !scenes[scene]?.board.includes(example.replace(/[.!?]$/, "")),
            );
            return { scene, token: data + "." + sign(data), ...(examples.length && { examples }) };
          }),
        },
      }
    : { reason: "textOnly" };
}

function readTicket(owner: string, token: string) {
  if ((secret()?.length ?? 0) < 32 || !/^[\w-]+\.[\w-]{43}$/.test(token)) return null;
  const [data, hash] = token.split(".");
  if (!timingSafeEqual(Buffer.from(hash), Buffer.from(sign(data)))) return null;
  try {
    const result = ticketSchema.safeParse(
      JSON.parse(Buffer.from(data, "base64url").toString("utf8")),
    );
    return result.success && result.data.owner === owner ? result.data : null;
  } catch {
    return null;
  }
}

async function voiceEvent(owner: string, reply: string, kind: string, elapsed?: number) {
  if (kind === "interruption") {
    const { count } = await audioDb()
      .from("tutor_vox_events")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", owner)
      .eq("reply_id", reply)
      .eq("kind", kind);
    if ((count ?? 0) >= 80) return;
  }
  await audioDb().from("tutor_vox_events").insert({
    owner_id: owner,
    reply_id: reply,
    kind,
    elapsed_ms: elapsed,
  });
}
const audio = (bytes: Uint8Array, details?: { model: string; cache: string; reason: string; ms?: number }) =>
  new Response(new Uint8Array(bytes).buffer, {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, no-store", ...(details ? { "X-Tutor-Voice-Model": details.model, "X-Tutor-Voice-Cache": details.cache, "X-Tutor-Voice-Reason": details.reason, ...(details.ms === undefined ? {} : { "X-Tutor-Voice-Ms": String(details.ms) }) } : {}) },
  });

export async function tutorVoiceRequest(owner: string, token: string, resume = false, liveAdminPilot = false, pilotReason = "not_admin_or_not_enabled") {
  const ticket = readTicket(owner, token);
  if (!ticket || !allowedForPilot(owner))
    return Response.json({ state: "unavailable" }, { status: 403 });
  const settings = await voiceSettings();
  if (!tutorEnabled(settings)) return Response.json({ state: "unavailable" }, { status: 503 });
  const livePilot = liveAdminPilot && !ticket.popup && process.env.TUTOR_LIVE_NARRATION !== "false" && !!process.env.GEMINI_API_KEY?.trim();
  const id = sign(JSON.stringify([owner, ticket.reply, ticket.index, ...(livePilot ? ["live-pilot-v2"] : [])]));
  const file = ticket.steady
    ? steadyFile(ticket.profileKey, ticket, ticket.anchor?.file)
    : sign(JSON.stringify([ticket.profileKey, ticket.text, ticket.sentenceEnd]));
  const path = `tutor/${owner}/${livePilot ? sign(JSON.stringify(["live-pilot-v2", file])) : file}.mp3`;
  const existing = await stored(path);
  if (existing) {
    await voiceEvent(owner, ticket.reply, "cache_hit");
    return audio(existing, { model: livePilot ? "unknown_cached" : "voxcpm2", cache: "server", reason: livePilot ? "cached_provider_not_recorded" : pilotReason });
  }
  if (ticket.exp <= Date.now()) return Response.json({ state: "expired" }, { status: 410 });
  if (ticket.profileKey !== profileKey(settings, ticket.popup === true))
    return Response.json({ state: "voice_settings_changed" }, { status: 409 });
  const { state, token: lease } = await rpc<{ state: string; token?: string }>("tutor_vox_claim", {
    p_id: id,
    p_owner: owner,
    p_reply: ticket.reply,
    p_resume: resume,
  });
  if (state === "queued" || state === "running")
    return Response.json({ state }, { status: 202, headers: { "Retry-After": "2" } });
  if (state === "failed") {
    // A previously rejected (not ambiguously accepted) provider job can be resumed
    // after its persisted cooldown. Surface that information even after prewarming.
    const { data: job } = await audioDb().from("tutor_vox_jobs").select("retry_after")
      .eq("id", id).eq("owner_id", owner).maybeSingle();
    if (job?.retry_after) {
      const seconds = Math.max(2, Math.ceil((Date.parse(job.retry_after) - Date.now()) / 1000) + 1);
      // 429, not 503: a busy provider cooldown is expected, not a server failure.
      return Response.json({ state: "retryable" }, { status: 429, headers: { "Retry-After": String(seconds) } });
    }
  }
  if (state !== "claimed") return Response.json({ state }, { status: 409 });

  const begin = Date.now();
  const deadline = AbortSignal.timeout(6 * 60 * 1000);
  const profile = masterVoice(settings);
  const attempts: LiveAttempt[] = [];
  let fallbackReason = livePilot ? "live_quota_unavailable" : pilotReason;
  let cooldown = 0;
  let submissions = 0;
  let completed = 0;
  const finish = (success: boolean, safeRetry = false) =>
    rpc<boolean>("tutor_vox_finish", {
      p_id: id,
      p_token: lease,
      p_success: success,
      p_backoff: cooldown,
      p_elapsed: Date.now() - begin,
      p_safe_retry: safeRetry,
    });
  try {
    const duplicate = await stored(path);
    if (duplicate) {
      await finish(true);
      await voiceEvent(owner, ticket.reply, "cache_hit");
      return audio(duplicate, { model: livePilot ? "unknown_cached" : "voxcpm2", cache: "server", reason: livePilot ? "cached_provider_not_recorded" : pilotReason });
    }
    // Keep existing queue, signed scripts and quota enforcement. Only an active admin can try Live.
    if (livePilot) {
      const daily = resolveVoxCloudLimit(settings);
      const perUser = settings.unlimitedTesting === true ? null : Number(settings.tutorDailyPerUser ?? 12);
      if (await rpc<boolean>("tutor_vox_reserve", { p_id: id, p_token: lease, p_daily: daily, p_user_daily: Number.isSafeInteger(perUser) ? perUser : null, p_retry: false })) {
        const live = await liveTutorNarration(ticket.text, deadline, attempts).catch(() => null);
        fallbackReason = attempts.map(x => x.model + ":" + x.reason + " (" + x.ms + "ms)").join("; ") || "live_unavailable";
        if (live) {
          const mp3 = encodeVoxAudio([{ samples: live.samples, sentenceEnd: ticket.sentenceEnd }], live.rate, profile.pauseMs, ticket.sentenceEnd);
          await upload(path, mp3, "audio/mpeg");
          if (!(await finish(true))) throw Error("Tutor voice lease expired.");
          console.info("[tutor-live] narration ready", live.model, Date.now() - begin);
          return audio(mp3, { model: live.model, cache: "miss", reason: fallbackReason, ms: Date.now() - begin });
        }
      }
      // Existing VoxCPM2 path remains unchanged below, including its own reservation.
    }
    const saved =
      profile.referenceEnabled && profile.reference
        ? await (ticket.popup ? popupReference(profile.reference) : readVoxReference(profile.reference))
        : null;
    // The producer renders in order, so later chunks can share the first clip's voice and pace.
    const anchorBytes = !ticket.popup && ticket.anchor
      ? await stored(`tutor/${owner}/${ticket.anchor.file}.mp3`)
      : null;
    const anchorAudio = anchorBytes ? decodeVoxAudio(anchorBytes) : null;
    const derivedVoice =
      !saved && anchorAudio ? voxVoiceAnchor(anchorAudio.pcm, anchorAudio.rate) : null;
    const sample = saved ?? (derivedVoice ? { bytes: derivedVoice, format: "wav" as const } : null);
    if (ticket.popup && !saved) throw Error("Popup master voice reference unavailable.");
    const reference = ticket.popup && saved && profile.reference
      ? await uploadPopupReference(profile.reference, saved, deadline)
      : sample
      ? await uploadVoxReference(
          sample.bytes,
          sample.format,
          AbortSignal.any([deadline, AbortSignal.timeout(30000)]),
        ).catch((error) => {
          if (saved) throw error;
          return null;
        })
      : null;
    if (ticket.popup) console.info('[popup-voice] reference ready ms', Date.now() - begin);
    const daily = resolveVoxCloudLimit(settings);
    const perUser =
      settings.unlimitedTesting === true ? null : Number(settings.tutorDailyPerUser ?? 12);
    const render = async (
      part: { text: string; sentenceEnd: boolean },
      depth = 0,
    ): Promise<{ rate: number; samples: Int16Array; sentenceEnd: boolean }[]> => {
      for (let attempt = 0; attempt < 3; attempt++) {
        deadline.throwIfAborted();
        if (
          submissions >= 8 ||
          !(await rpc<boolean>("tutor_vox_reserve", {
            p_id: id,
            p_token: lease,
            p_daily: daily,
            p_user_daily: Number.isSafeInteger(perUser) ? perUser : null,
            p_retry: attempt > 0,
          }))
        )
          throw Error("VoxCPM2 request quota or lease unavailable.");
        submissions++;
        try {
          const inferenceBegan = Date.now();
          const bytes = await generateVoxCloudAudio(
            part.text,
            profile.instruction,
            reference,
            AbortSignal.any([deadline, AbortSignal.timeout(110000)]),
          );
          if (ticket.popup) console.info('[popup-voice] provider audio ready ms', Date.now() - inferenceBegan);
          if (ticket.popup && popupRemoteReference && popupRemoteReference.reference === reference) {
            popupRemoteReference.verifiedAt = Date.now();
          }
          const { rate, pcm } = decodeVoxAudio(bytes);
          completed++;
          return [
            {
              rate,
              samples: pcm,
              sentenceEnd: part.sentenceEnd,
            },
          ];
        } catch (error) {
          if (error instanceof VoxCloudLengthError) {
            const halves = depth < 2 && splitVoxCloudPart(part);
            if (!halves) throw error;
            const first = await render(halves[0], depth + 1);
            return first.concat(await render(halves[1], depth + 1));
          }
          if (!(error instanceof VoxCloudError)) throw error;
          cooldown = Math.max(cooldown, error.backoff);
          if (/rate limit/i.test(error.message))
            await voiceEvent(owner, ticket.reply, "rate_limit");
          if (/busy/i.test(error.message)) await voiceEvent(owner, ticket.reply, "backend_busy");
          // For Popup, persist the provider cooldown and return promptly. The
          // existing signed-job retry protocol resumes only a safely rejected
          // job after the cooldown; do not spend 20–60 seconds sleeping inside
          // the preview HTTP request. Keep Tutor behavior unchanged.
          if (ticket.popup || !error.retryable || attempt >= 2 || error.backoff > 30) throw error;
          await new Promise((res) =>
            setTimeout(res, Math.max(2, error.backoff) * 2 ** attempt * 1000),
          );
          cooldown = 0;
        }
      }
      throw Error("VoxCPM2 could not render this part.");
    };
    const parts = await render(ticket);
    const rate = parts[0].rate;
    if (parts.some((part) => part.rate !== rate)) throw Error("Inconsistent VoxCPM2 sample rate.");
    let speed = profile.speed;
    if (ticket.anchor && anchorAudio && !ticket.popup) {
      const shape = speechShape(ticket.text);
      if (
        shape.units >= 12 &&
        ticket.anchor.units >= 12 &&
        Math.abs(shape.myanmarShare - ticket.anchor.myanmarShare) <= 0.2
      ) {
        const baseline = voxVoicedSeconds(anchorAudio.pcm, anchorAudio.rate);
        const rendered = parts.reduce((sum, part) => sum + voxVoicedSeconds(part.samples, rate), 0);
        if (baseline >= 1.75 && rendered >= 1.75) {
          const desired = ticket.anchor.units / baseline / (shape.units / rendered);
          const correction = desired / profile.speed;
          if (Math.abs(correction - 1) >= 0.08)
            speed *= Math.min(1.15, Math.max(0.85, 1 + (correction - 1) * 0.7));
        }
      }
    }
    const adjusted = parts.map((part) => ({
      ...part,
      samples: pitchPreservingSpeed(part.samples, rate, speed),
    }));
    const mp3 = encodeVoxAudio(adjusted, rate, profile.pauseMs, ticket.sentenceEnd);
    await upload(path, mp3, "audio/mpeg");
    if (!(await finish(true))) throw Error("VoxCPM2 lease expired.");
    return audio(mp3, { model: "voxcpm2", cache: "miss", reason: fallbackReason, ms: Date.now() - begin });
  } catch (error) {
    if (ticket.popup) popupRemoteReference = undefined;
    const safeRetry = completed === 0 && error instanceof VoxCloudError && error.retryable;
    const finalized = await finish(false, safeRetry).catch(() => false);
    return Response.json(
      { state: safeRetry && finalized ? "retryable" : "unavailable" },
      { status: safeRetry && finalized ? 429 : 503, ...(safeRetry && finalized ? { headers: { "Retry-After": String(Math.max(2, cooldown)) } } : {}) },
    );
  }
}

export async function tutorVoiceAction(
  owner: string,
  token: string,
  action: string,
  elapsed?: number,
) {
  const ticket = readTicket(owner, token);
  if (!ticket || ticket.exp <= Date.now())
    return Response.json({ error: "Invalid voice ticket" }, { status: 403 });
  if (action === "cancel") {
    await audioDb()
      .from("tutor_vox_jobs")
      .update({ state: "cancelled" })
      .eq("owner_id", owner)
      .eq("reply_id", ticket.reply)
      .eq("state", "queued");
  } else {
    await voiceEvent(owner, ticket.reply, action, elapsed);
  }
  return new Response(null, { status: 204 });
}
