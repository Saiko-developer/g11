import { randomUUID } from "node:crypto";
import { audioDb, rpc } from "./store.server";
import { generateVoxCloudAudio, VoxCloudError } from "./vox-cloud-api.server";
import { decodeVoxAudio, encodeVoxAudio } from "./vox-cloud-audio.server";
import {
  loadVoxCloudSettings,
  resolveVoxCloudLimit,
  uploadVoxMaster,
  voxMasterProfile,
  voxCloudConfigured,
} from "./vox-cloud-profile.server";
import { prepareVoxCloudScript } from "./vox-cloud-script";
import { VOX_MASTER_SAMPLES } from "./vox-cloud-settings";
import { masterVoxPart, measureVoxVoice, decodeNewVoxPart } from "./vox-master-audio.server";

export async function previewVoxMaster(
  owner: string,
  sample: keyof typeof VOX_MASTER_SAMPLES,
  cloningMode: "reference" | "ultimate",
  signal: AbortSignal,
) {
  const settings = await loadVoxCloudSettings();
  if (!voxCloudConfigured(settings)) throw Error("VoxCPM2 Cloud API is disabled.");
  const profile = { ...voxMasterProfile(settings), cloningMode };
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(110_000)]);
  const id = randomUUID();
  const began = Date.now();
  const claim = await rpc<{ state: string; token?: string }>("tutor_vox_claim", {
    p_id: id,
    p_owner: owner,
    p_reply: id,
    p_resume: false,
  });
  if (claim.state !== "claimed" || !claim.token) {
    if (claim.state === "queued") {
      await audioDb()
        .from("tutor_vox_jobs")
        .update({ state: "cancelled" })
        .eq("id", id)
        .eq("owner_id", owner)
        .eq("state", "queued");
    }
    throw Error("VoxCPM2 is busy. Try the preview again after the current job finishes.");
  }
  const args = { p_id: id, p_token: claim.token };
  let success = false;
  let backoff = 0;
  try {
    const master = await uploadVoxMaster(profile, deadline);
    const perUser = Number(settings.tutorDailyPerUser ?? 12);
    if (
      !(await rpc<boolean>("tutor_vox_reserve", {
        ...args,
        p_daily: resolveVoxCloudLimit(settings),
        p_user_daily:
          settings.unlimitedTesting === true || !Number.isSafeInteger(perUser) ? null : perUser,
        p_retry: false,
      }))
    )
      throw Error("VoxCPM2 request quota or lease is unavailable.");
    const text = prepareVoxCloudScript(VOX_MASTER_SAMPLES[sample]);
    const submitted = Date.now();
    const bytes = await generateVoxCloudAudio(
      text,
      profile.instruction,
      master.reference,
      deadline,
      master.transcript,
    );
    const generationMs = Date.now() - submitted;
    const audio = decodeNewVoxPart(bytes);
    const referenceAudio = decodeVoxAudio(master.sample.bytes);
    const reference = measureVoxVoice(referenceAudio.pcm, referenceAudio.rate);
    const result = masterVoxPart(audio.pcm, audio.rate, text, profile, reference);
    const output = encodeVoxAudio(
      [{ samples: result.samples, sentenceEnd: true }],
      audio.rate,
      profile.pauseMs,
    );
    success = true;
    return {
      sample,
      cloningMode,
      generationMs,
      raw: result.raw,
      adjusted: measureVoxVoice(result.samples, audio.rate),
      reference,
      targetActiveSeconds: result.targetActiveSeconds,
      flags: result.flags,
      audio: Buffer.from(output).toString("base64"),
    };
  } catch (error) {
    if (error instanceof VoxCloudError) backoff = error.backoff;
    throw error;
  } finally {
    await rpc("tutor_vox_finish", {
      ...args,
      p_success: success,
      p_backoff: backoff,
      p_elapsed: Date.now() - began,
      p_safe_retry: false,
    }).catch(() => undefined);
  }
}
