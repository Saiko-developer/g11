import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { audioDb, rpc, stored, upload } from "@/lib/permanent-audio/store.server";
import {
  generateVoxCloudAudio,
  VoxCloudError,
  VoxCloudLengthError,
} from "@/lib/permanent-audio/vox-cloud-api.server";
import {
  decodeVoxAudio,
  encodeVoxAudio,
} from "@/lib/permanent-audio/vox-cloud-audio.server";
import {
  uploadVoxMaster,
  VoxMasterReferenceError,
  voxMasterIdentity,
  voxMasterProfile,
  voxCloudConfigured,
  resolveVoxCloudLimit,
} from "@/lib/permanent-audio/vox-cloud-profile.server";
import { masterVoxPart, measureVoxVoice, decodeNewVoxPart, VoxVoiceQualityError } from "@/lib/permanent-audio/vox-master-audio.server";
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
const profileKey = (settings: unknown) =>
  sign(JSON.stringify(voxMasterIdentity(voxMasterProfile(settings))));

function steadyFile(key: string, part: { text: string; sentenceEnd: boolean }, anchor?: string) {
  return sign(JSON.stringify([key, part.text, part.sentenceEnd, "steady-v1", anchor ?? null]));
}

export async function issueTutorVoiceTicket(
  owner: string,
  raw: string,
  recovered?: string,
): Promise<{ ticket: TutorVoiceTicket } | { reason: TutorVoiceUnavailableReason }> {
  if ((secret()?.length ?? 0) < 32) return { reason: "unconfigured" };
  if (!allowedForPilot(owner)) return { reason: "restricted" };
  const settings = await voiceSettings();
  if (!tutorEnabled(settings)) return { reason: "unconfigured" };
  const id = randomUUID();
  const exp = Date.now() + 24 * 60 * 60 * 1000;
  const key = profileKey(settings);
  const reply = parseTutorReply(raw);
  const scenes = tutorSpokenScenes(reply, recovered);
  const legacyNote = /<ui_display\s*>/i.test(raw);
  const chunks = tutorSpeechChunks(scenes);
  if (
    scenes.some(
      (scene, index) =>
        (scene.board || recovered !== undefined) && !chunks.some((chunk) => chunk.scene === index),
    )
  )
    return { reason: "textOnly" };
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
const audio = (bytes: Uint8Array) =>
  new Response(new Uint8Array(bytes).buffer, {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, no-store" },
  });

export async function tutorVoiceRequest(owner: string, token: string, resume = false) {
  const ticket = readTicket(owner, token);
  if (!ticket || !allowedForPilot(owner))
    return Response.json({ state: "unavailable" }, { status: 403 });
  const settings = await voiceSettings();
  if (!tutorEnabled(settings)) return Response.json({ state: "unavailable" }, { status: 503 });
  const id = sign(JSON.stringify([owner, ticket.reply, ticket.index]));
  const file = ticket.steady
    ? steadyFile(ticket.profileKey, ticket, ticket.anchor?.file)
    : sign(JSON.stringify([ticket.profileKey, ticket.text, ticket.sentenceEnd]));
  const path = `tutor/${owner}/${file}.mp3`;
  const existing = await stored(path);
  if (existing) {
    await voiceEvent(owner, ticket.reply, "cache_hit");
    return audio(existing);
  }
  if (ticket.exp <= Date.now()) return Response.json({ state: "expired" }, { status: 410 });
  if (ticket.profileKey !== profileKey(settings))
    return Response.json({ state: "voice_settings_changed" }, { status: 409 });
  const { state, token: lease } = await rpc<{ state: string; token?: string }>("tutor_vox_claim", {
    p_id: id,
    p_owner: owner,
    p_reply: ticket.reply,
    p_resume: resume,
  });
  if (state === "queued" || state === "running")
    return Response.json({ state }, { status: 202, headers: { "Retry-After": "2" } });
  if (state !== "claimed") return Response.json({ state }, { status: 409 });

  const begin = Date.now();
  const deadline = AbortSignal.timeout(6 * 60 * 1000);
  const profile = voxMasterProfile(settings);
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
      return audio(duplicate);
    }
    const master = await uploadVoxMaster(profile, AbortSignal.any([deadline, AbortSignal.timeout(30000)]));
    const sample = decodeVoxAudio(master.sample.bytes);
    const benchmark = measureVoxVoice(sample.pcm, sample.rate);
    let qualityRetryUsed = false;
    const daily = resolveVoxCloudLimit(settings);
    const perUser =
      settings.unlimitedTesting === true ? null : Number(settings.tutorDailyPerUser ?? 12);
    const render = async (
      part: { text: string; sentenceEnd: boolean },
      depth = 0,
    ): Promise<{ rate: number; samples: Int16Array; text: string; sentenceEnd: boolean }[]> => {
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
          const bytes = await generateVoxCloudAudio(
            part.text,
            profile.instruction,
            master.reference,
            AbortSignal.any([deadline, AbortSignal.timeout(110000)]),
            master.transcript,
          );
          const { rate, pcm } = decodeNewVoxPart(bytes);
          completed++;
          return [
            {
              rate,
              samples: pcm,
              text: part.text,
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
          if (error instanceof VoxVoiceQualityError) {
            if (qualityRetryUsed) throw error;
            qualityRetryUsed = true;
          }
          if (!(error instanceof VoxCloudError)) throw error;
          cooldown = Math.max(cooldown, error.backoff);
          if (/rate limit/i.test(error.message))
            await voiceEvent(owner, ticket.reply, "rate_limit");
          if (/busy/i.test(error.message)) await voiceEvent(owner, ticket.reply, "backend_busy");
          if (!error.retryable || attempt >= 2 || error.backoff > 30) throw error;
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
    const adjusted = parts.map((part) => {
      const result = masterVoxPart(part.samples, rate, part.text, profile, benchmark);
      return { ...part, ...result };
    });
    if (adjusted.some((part) => part.flags.length))
      await voiceEvent(owner, ticket.reply, "voice_review").catch(() => undefined);
    const mp3 = encodeVoxAudio(adjusted, rate, profile.pauseMs, ticket.sentenceEnd);
    await upload(path, mp3, "audio/mpeg");
    if (!(await finish(true))) throw Error("VoxCPM2 lease expired.");
    return audio(mp3);
  } catch (error) {
    await finish(false, completed === 0 && error instanceof VoxCloudError && error.retryable).catch(
      () => {},
    );
    return Response.json(
      { state: error instanceof VoxMasterReferenceError ? "master_reference_unavailable" : "unavailable" },
      { status: 503 },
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
