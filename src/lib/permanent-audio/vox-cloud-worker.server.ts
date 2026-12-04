import { createHash } from "node:crypto";
import { findAudioClip } from "./catalog.server";
import { inspectMp3 } from "./codec.server";
import { audioDb, event, rpc, stored, upload, version } from "./store.server";
import { AUDIO_BUCKET, MAX_MP3_UPLOAD_BYTES, type AudioJob } from "./types";
import { generateVoxCloudAudio, VoxCloudError, VoxCloudLengthError } from "./vox-cloud-api.server";
import { decodeVoxAudio, encodeVoxAudio } from "./vox-cloud-audio.server";
import {
  loadVoxCloudSettings,
  readVoxMaster,
  uploadVoxMaster,
  VoxMasterReferenceError,
  voxCloudProfile,
  voxMasterIdentity,
  voxMasterProfile,
  voxCloudDailyRequestLimit,
} from "./vox-cloud-profile.server";
import {
  masterVoxPart,
  measureVoxVoice,
  decodeNewVoxPart,
  VoxVoiceQualityError,
} from "./vox-master-audio.server";
import {
  splitVoxCloudPart,
  voxCloudNeedsShorterPart,
  voxCloudScriptParts,
  type VoxCloudPart,
} from "./vox-cloud-script";

type CloudJob = AudioJob & { vox_cloud_settings: unknown; allow_generation: boolean };

export async function workOneVoxCloudJob(clips?: string[]) {
  const [job] = await rpc<CloudJob[]>("lesson_mp3_vox_cloud_claim", { p_clips: clips ?? null });
  if (!job) {
    let retryInMs: number | undefined;
    if (clips?.length) {
      const { data } = await audioDb()
        .from("lesson_mp3_jobs")
        .select("id")
        .eq("engine", "voxcpm2_cloud")
        .eq("state", "queued")
        .in("clip_id", clips)
        .limit(1);
      if (data?.length) retryInMs = 4000;
    }
    return {
      state: "idle",
      retryInMs,
      message: "The VoxCPM2 Cloud queue is empty, busy, or cooling down.",
    };
  }
  const args = { p_job: job.id, p_token: job.token };
  const step = async (patch: Record<string, unknown>) => {
    if (!(await rpc<boolean>("lesson_mp3_vox_cloud_step", { ...args, p_patch: patch })))
      throw Error("VoxCPM2 Cloud worker lease expired.");
  };
  const deadline = AbortSignal.timeout(7 * 60 * 1000);
  const began = Date.now();
  const monitor = (kind: string, detail?: string) =>
    event(job.version_id, kind, detail).catch(() => undefined);
  let stage = "loading the script and saved audio";
  try {
    const clip = await findAudioClip(job.clip_id);
    const row = await version(job.version_id);
    if (!clip || !row || clip.script_hash !== row.script_hash)
      throw Error("The teaching script identity changed.");
    if (job.asset_token && row.provider !== "voxcpm2_cloud") {
      const { error } = await audioDb()
        .from("lesson_mp3_versions")
        .update({
          provider: "voxcpm2_cloud",
          voice: "VoxCPM2 Cloud API",
          model: "OpenBMB VoxCPM2",
        })
        .eq("id", row.id)
        .eq("status", "generating");
      if (error) throw Error("Could not set the moved job's audio provider.");
    }
    const profile = voxMasterProfile(await loadVoxCloudSettings());
    const parts = voxCloudScriptParts(row.script_text ?? clip.text);
    const key = createHash("sha256")
      .update(
        JSON.stringify(
          job.asset_token
            ? [parts, voxMasterIdentity(profile), job.asset_token]
            : [parts, voxMasterIdentity(profile)],
        ),
      )
      .digest("hex")
      .slice(0, 32);
    const path = `grade-${clip.grade}/unit-${String(clip.unit).padStart(2, "0")}/${clip.section}/${row.id}/${key}`;
    let mp3Path = path + "/audio.mp3";
    let cached = await stored(mp3Path);
    if (!cached && !job.allow_generation && job.vox_cloud_settings) {
      // Resume a completed pre-upgrade MP3. Never combine old parts with the master profile.
      const legacy = [
        1,
        parts,
        voxCloudProfile(job.vox_cloud_settings),
        ...(job.asset_token ? [job.asset_token] : []),
      ];
      const legacyKey = createHash("sha256")
        .update(JSON.stringify(legacy))
        .digest("hex")
        .slice(0, 32);
      const legacyPath = path.slice(0, -key.length) + legacyKey + "/audio.mp3";
      cached = await stored(legacyPath);
      if (cached) mp3Path = legacyPath;
    }
    let mp3 = cached;
    const intermediate: string[] = [];
    if (!mp3) {
      let rate = 0;
      let outputSamples = 0;
      const rendered: { text: string; samples: Int16Array; sentenceEnd: boolean }[] = [];
      let master: Awaited<ReturnType<typeof uploadVoxMaster>> | undefined;
      let qualityRetryUsed = false;
      let dailyLimit: number | null | undefined;

      const splits = new Set<string>();
      if (job.attempts > 1) {
        const { data, error } = await audioDb()
          .from("lesson_mp3_events")
          .select("detail")
          .eq("version_id", row.id)
          .eq("kind", "vox_cloud_split");
        if (error) throw Error("VoxCPM2 Cloud could not load the saved split plan.");
        for (const { detail } of data ?? []) {
          if (typeof detail === "string" && detail.startsWith(key + "/"))
            splits.add(detail.slice(key.length + 1));
        }
      }

      type RenderPart = VoxCloudPart & { id: string; depth: number; share: number };
      const remaining: RenderPart[] = parts.map((part, index) => ({
        ...part,
        id: String(index),
        depth: 0,
        share: 1 / parts.length,
      }));
      let completed = 0;
      const subdivide = (part: RenderPart) => {
        const children = part.depth < 5 ? splitVoxCloudPart(part) : null;
        if (!children)
          throw Error(
            "VoxCPM2 rejected a short part for length. Try a shorter voice reference or instruction.",
          );
        remaining.unshift(
          ...children.map((child, index) => ({
            ...child,
            id: `${part.id}-${index}`,
            depth: part.depth + 1,
            share: part.share / 2,
          })),
        );
      };

      while (remaining.length) {
        const part = remaining.shift()!;
        deadline.throwIfAborted();
        stage = "reading stored audio parts";
        const storedPath = path + `/part-${part.id}.wav`;
        const cachedMp3Path = path + `/part-${part.id}.mp3`;
        let bytes = (await stored(cachedMp3Path)) ?? (await stored(storedPath));
        let decoded: ReturnType<typeof decodeVoxAudio> | undefined;
        if (!bytes && (splits.has(part.id) || voxCloudNeedsShorterPart(part))) {
          subdivide(part);
          continue;
        }
        if (!bytes) {
          if (!job.allow_generation)
            throw Error("Stored audio is incomplete. Explicit Retry is required for new requests.");
          if (!master) {
            stage = "preparing the approved master reference";
            master = await uploadVoxMaster(
              profile,
              AbortSignal.any([deadline, AbortSignal.timeout(30000)]),
            );
          }
          stage = "submitting a script part to Hugging Face";
          if (dailyLimit === undefined) dailyLimit = await voxCloudDailyRequestLimit();
          let rejectedForLength = false;
          for (let attempt = 0; ; attempt++) {
            if (
              !(await rpc<boolean>("lesson_mp3_vox_cloud_reserve", {
                ...args,
                p_daily: dailyLimit,
              }))
            )
              throw Error(
                dailyLimit === null
                  ? "VoxCPM2 Cloud worker lease expired."
                  : "VoxCPM2 Cloud reached its configured daily request limit or the worker lease expired.",
              );
            if (attempt) await monitor("vox_cloud_retry");
            try {
              bytes = await generateVoxCloudAudio(
                part.text,
                profile.instruction,
                master.reference,
                AbortSignal.any([deadline, AbortSignal.timeout(110000)]),
                master.transcript,
              );
              decoded = decodeNewVoxPart(bytes);
              break;
            } catch (error) {
              if (error instanceof VoxCloudError && /rate limit/i.test(error.message))
                await monitor("vox_cloud_rate_limit");
              if (error instanceof VoxCloudError && /busy/i.test(error.message))
                await monitor("vox_cloud_busy");
              if (error instanceof VoxVoiceQualityError) {
                if (qualityRetryUsed) throw error;
                qualityRetryUsed = true;
              }
              if (error instanceof VoxCloudLengthError) {
                rejectedForLength = true;
                break;
              }
              if (
                !(error instanceof VoxCloudError) ||
                !error.retryable ||
                attempt >= 2 ||
                error.backoff > 30
              )
                throw error;
              await new Promise((resolve) =>
                setTimeout(
                  resolve,
                  Math.max(2 ** (attempt + 1), error.backoff * 2 ** attempt) * 1000,
                ),
              );
              deadline.throwIfAborted();
            }
          }
          if (rejectedForLength) {
            subdivide(part);
            await event(row.id, "vox_cloud_split", key + "/" + part.id);
            continue;
          }
          if (!bytes) throw Error("VoxCPM2 returned no audio for a script part.");
          stage = "saving a generated audio part";
          if (bytes[0] === 82 && bytes[1] === 73) await upload(storedPath, bytes, "audio/wav");
          else await upload(cachedMp3Path, bytes, "audio/mpeg");
        }
        intermediate.push(cachedMp3Path, storedPath);
        stage = "decoding a stored audio part";
        const audio = decoded ?? decodeVoxAudio(bytes);
        if (rate && rate !== audio.rate)
          throw Error("VoxCPM2 returned parts with inconsistent sample rates.");
        rate = audio.rate;
        outputSamples += audio.pcm.length;
        if ((outputSamples / rate / profile.speed) * 12000 >= MAX_MP3_UPLOAD_BYTES)
          throw Error("Split this long teaching script into shorter Audio Manager clips.");
        rendered.push({
          text: part.text,
          samples: audio.pcm,
          sentenceEnd: part.sentenceEnd,
        });
        completed += part.share;
        stage = "saving audio progress";
        await step({ progress: remaining.length ? Math.min(89, Math.round(completed * 90)) : 90 });
      }
      stage = "combining the audio parts";
      deadline.throwIfAborted();
      await step({ progress: 92 });
      const sample = master?.sample ?? (await readVoxMaster(profile));
      const referenceAudio = decodeVoxAudio(sample.bytes);
      const benchmark = measureVoxVoice(referenceAudio.pcm, referenceAudio.rate);
      const flags = new Set<string>();
      for (const part of rendered) {
        const adjusted = masterVoxPart(part.samples, rate, part.text, profile, benchmark);
        adjusted.flags.forEach((flag) => flags.add(flag));
        part.samples = adjusted.samples;
      }
      if (flags.size) await monitor("vox_cloud_voice_review", [...flags].join(", "));
      mp3 = encodeVoxAudio(rendered, rate, profile.pauseMs);
      stage = "saving the combined MP3";
      deadline.throwIfAborted();
      await step({ progress: 97 });
      await upload(mp3Path, mp3, "audio/mpeg");
    }
    stage = "preparing the MP3 for review";
    await step({ progress: 99 });
    const info = inspectMp3(mp3);
    await step({
      status: "pending",
      storage_path: mp3Path,
      bytes: info.bytes,
      duration: info.duration,
      progress: 100,
    });
    if (intermediate.length)
      await audioDb()
        .storage.from(AUDIO_BUCKET)
        .remove(intermediate)
        .catch(() => undefined);
    await monitor(cached ? "recovered_mp3" : "vox_cloud_ready");
    await monitor(
      cached ? "vox_cloud_cache_hit" : "vox_cloud_render_ms",
      cached ? undefined : String(Date.now() - began),
    );
    return { state: "pending", version: row.id, reused: Boolean(cached) };
  } catch (error) {
    const message =
      error instanceof VoxCloudError || error instanceof VoxMasterReferenceError
        ? error.message
        : error instanceof Error &&
            /^(The teaching script|Stored audio|VoxCPM2|Split|An audio script|The selected)/.test(
              error.message,
            )
          ? error.message
          : deadline.aborted
            ? "VoxCPM2 Cloud reached its processing time limit. Resume checks the saved parts."
            : `VoxCPM2 Cloud stopped while ${stage}. Resume checks stored audio.`;
    await step({
      status: "failed",
      error: message,
      ...(error instanceof VoxCloudError && error.backoff ? { backoff: error.backoff } : {}),
    }).catch(() => undefined);
    await monitor("vox_cloud_failed");
    return { state: "failed", message };
  }
}
