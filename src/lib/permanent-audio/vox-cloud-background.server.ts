import { z } from "zod";
import { audioDb, rpc } from "./store.server";
import type { AudioJob } from "./types";
import { voxCloudConfigured } from "./vox-cloud-profile.server";
import {
  VOX_CLOUD_CONTINUATION_PREFIX,
  VOX_CLOUD_RECOVERY_PREFIX,
  VOX_CLOUD_RETRY_PREFIX,
  workOneVoxCloudJob,
} from "./vox-cloud-worker.server";

const MAX_BATCH_VERSIONS = 200;
const batchSchema = z.object({
  versions: z.array(z.string().uuid()).min(1).max(MAX_BATCH_VERSIONS),
});

export function voxCloudBackgroundEnabled() {
  return process.env.AUDIO_VOXCPM2_CLOUD_BACKGROUND === "true";
}

function batchFrom(settings: { fixedBackgroundBatch?: unknown } | null | undefined) {
  return batchSchema.safeParse(settings?.fixedBackgroundBatch).data;
}

export function voxCloudBackgroundStatus(settings: Parameters<typeof batchFrom>[0]) {
  const versions = batchFrom(settings)?.versions ?? [];
  return { active: versions.length > 0, versions };
}

async function control() {
  const { data, error } = await audioDb()
    .from("lesson_mp3_control")
    .select("vox_cloud_settings,vox_cloud_next")
    .eq("id", 1)
    .single();
  if (error || !data) throw Error("Could not load VoxCPM2 Cloud queue settings.");
  return data;
}

async function saveBatch(
  settings: Record<string, unknown>,
  batch: z.infer<typeof batchSchema> | null,
) {
  const { data, error } = await audioDb()
    .from("lesson_mp3_control")
    .update({ vox_cloud_settings: { ...settings, fixedBackgroundBatch: batch } })
    .eq("id", 1)
    .eq("vox_cloud_settings", JSON.stringify(settings))
    .select("id")
    .maybeSingle();
  if (error) throw Error("Could not save the VoxCPM2 Cloud batch.");
  return Boolean(data);
}

export async function setVoxCloudBackgroundBatch(clips: string[]) {
  const requested: string[] = [];
  if (clips.length) {
    const { data, error } = await audioDb()
      .from("lesson_mp3_jobs")
      .select("version_id")
      .eq("engine", "voxcpm2_cloud")
      .eq("state", "queued")
      .in("clip_id", clips);
    if (error || !data?.length) throw Error("There are no eligible queued Cloud clips.");
    requested.push(...data.map((job) => job.version_id));
  }

  // Another device or the worker may update the shared batch while this request
  // runs. Retry the compare-and-swap against the latest settings.
  for (let attempt = 0; attempt < 4; attempt++) {
    const { vox_cloud_settings: settings } = await control();
    const existing = batchFrom(settings)?.versions ?? [];
    const versions = [...new Set([...existing, ...requested])];
    const added = versions.length - existing.length;
    if (requested.length ? added === 0 : existing.length === 0) return { added };
    if (versions.length > MAX_BATCH_VERSIONS)
      throw Error("This batch is full. Add more clips after it finishes.");

    if (await saveBatch(settings, requested.length ? batchSchema.parse({ versions }) : null))
      return { added };
  }
  throw Error("Cloud queue settings changed. Refresh and try again.");
}

type BatchJob = Pick<AudioJob, "clip_id" | "version_id" | "attempts" | "state"> & {
  lesson_mp3_versions: { last_error: string | null; status: string };
};

export async function workVoxCloudBackgroundBatch() {
  const { vox_cloud_settings: settings, vox_cloud_next: next } = await control();
  const batch = batchFrom(settings);
  if (!voxCloudConfigured(settings) || !batch) return { state: "idle" };
  if (Date.parse(next ?? "") > Date.now()) return { state: "cooling-down" };

  const { data, error } = await audioDb()
    .from("lesson_mp3_jobs")
    .select(
      "clip_id,version_id,attempts,state,lesson_mp3_versions!inner(last_error,status),lesson_mp3_catalog!inner(removed_from_lesson)",
    )
    .eq("engine", "voxcpm2_cloud")
    .eq("lesson_mp3_catalog.removed_from_lesson", false)
    .in("version_id", batch.versions);
  if (error || !data) throw Error("Could not load the VoxCPM2 Cloud batch.");

  const jobs = data as unknown as BatchJob[];
  const clips: string[] = [];
  let recoveryDeferred = false;
  for (const job of jobs) {
    const { last_error: failure, status } = job.lesson_mp3_versions;
    if ((job.state === "queued" && status === "queued") || job.state === "running") {
      clips.push(job.clip_id);
    } else if (job.state === "failed" || job.state === "interrupted") {
      const continuation = failure?.startsWith(VOX_CLOUD_CONTINUATION_PREFIX);
      const retry = job.attempts < 3 && failure?.startsWith(VOX_CLOUD_RETRY_PREFIX);
      const recover =
        (job.state === "interrupted" || failure?.startsWith(VOX_CLOUD_RECOVERY_PREFIX)) &&
        job.attempts < 4;
      if (!continuation && !retry && !recover) continue;
      try {
        if (
          await rpc<boolean>("lesson_mp3_vox_cloud_requeue", {
            p_version: job.version_id,
            p_generate: Boolean(continuation || retry),
          })
        )
          clips.push(job.clip_id);
      } catch {
        // A recovery error on one clip must not keep queued siblings from running.
        recoveryDeferred = true;
      }
    }
  }

  if (!clips.length) {
    if (recoveryDeferred) return { state: "recovery-deferred" };
    await saveBatch(settings, null);
    return { state: "complete" };
  }

  return workOneVoxCloudJob(clips, { versions: batch.versions });
}
