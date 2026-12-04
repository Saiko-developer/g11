import { createHash } from "node:crypto";
import { z } from "zod";
import { audioDb, stored, upload } from "./store.server";
import { inspectMp3, pcm16Wav } from "./codec.server";
import { readAudioBytes, uploadVoxReference } from "./vox-cloud-api.server";
import {
  VOX_CLOUD_DEFAULTS,
  VOX_CLOUD_LIMIT_BYTES,
  VOX_REFERENCE_ID,
  VOX_MASTER_DEFAULTS,
  VOX_MASTER_VERSION,
} from "./vox-cloud-settings";

export function voxCloudConfigured(settings: unknown) {
  if (typeof settings !== "object" || settings === null) return false;
  const override = process.env.AUDIO_VOXCPM2_CLOUD_ENABLED?.trim();
  if (override === "true" || override === "false") return override === "true";
  return "enabled" in settings && settings.enabled === true;
}

export async function voxCloudEnabled() {
  const { data, error } = await audioDb()
    .from("lesson_mp3_control")
    .select("vox_cloud_settings")
    .eq("id", 1)
    .maybeSingle();
  return !error && voxCloudConfigured(data?.vox_cloud_settings);
}
export async function voxCloudDailyRequestLimit(): Promise<number | null> {
  const { data, error } = await audioDb()
    .from("lesson_mp3_control")
    .select("vox_cloud_settings")
    .eq("id", 1)
    .maybeSingle();
  if (error || !data) throw Error("VoxCPM2 Cloud could not load its request limit.");

  return resolveVoxCloudLimit(data.vox_cloud_settings);
}

export function resolveVoxCloudLimit(settings: {
  dailyRequestLimit?: unknown;
  unlimitedTesting?: unknown;
}): number | null {
  if (settings.unlimitedTesting === true) return null;
  const projectLimit = settings.dailyRequestLimit;
  const fallback = Number(process.env.AUDIO_VOXCPM2_CLOUD_DAILY_REQUESTS?.trim() || 12);
  const configured =
    typeof projectLimit === "number" && Number.isInteger(projectLimit) && projectLimit >= 0
      ? projectLimit
      : fallback;
  if (!Number.isInteger(configured) || configured < 0) return 12;
  // A SQL null skips the cap in the existing RPC and still records the request.
  return configured === 0 ? null : Math.min(10000, configured);
}

export const voxCloudProfileSchema = z.object({
  instruction: z.string().trim().min(1).max(400),
  speed: z.number().min(0.8).max(1.2),
  pauseMs: z.number().int().min(400).max(600),
  referenceEnabled: z.boolean(),
  reference: z.string().regex(VOX_REFERENCE_ID).nullable(),
});

const referencePath = (id: string) => "voice-references/voxcpm2/" + id;

export function voxCloudProfile(saved: unknown) {
  return voxCloudProfileSchema.parse({ ...VOX_CLOUD_DEFAULTS, ...(saved as object) });
}

export async function readVoxReference(id: string) {
  if (!VOX_REFERENCE_ID.test(id)) throw Error("Invalid reference audio selection.");
  const bytes = await stored(referencePath(id));
  if (!bytes) throw Error("The selected VoxCPM2 reference audio is missing.");
  const format = bytes[0] === 82 && bytes[1] === 73 ? "wav" : "mp3";
  return { bytes: new Uint8Array(bytes), format } as const;
}

export const voxMasterProfileSchema = voxCloudProfileSchema.extend({
  referenceTranscript: z.string().trim().max(1200).default(""),
  cloningMode: z.enum(["reference", "ultimate"]).default("reference"),
  burmesePace: z.number().min(2).max(10).default(VOX_MASTER_DEFAULTS.burmesePace),
  englishPace: z.number().min(1).max(5).default(VOX_MASTER_DEFAULTS.englishPace),
});

export const VOX_MASTER_REQUIRED = "VoxCPM2 needs an approved master reference in Audio Manager.";
export class VoxMasterReferenceError extends Error {}

export function voxMasterProfile(saved: unknown) {
  const settings = saved as { masterProfile?: unknown } | null;
  return voxMasterProfileSchema.parse({
    ...VOX_MASTER_DEFAULTS,
    ...((settings?.masterProfile ?? saved) as object),
  });
}

export type VoxMasterProfile = ReturnType<typeof voxMasterProfile>;
export function voxMasterIdentity(profile: VoxMasterProfile) {
  return [VOX_MASTER_VERSION, profile];
}

export async function loadVoxCloudSettings() {
  const { data, error } = await audioDb()
    .from("lesson_mp3_control")
    .select("vox_cloud_settings")
    .eq("id", 1)
    .maybeSingle();
  if (error || !data) throw Error("VoxCPM2 master settings are unavailable.");
  return data.vox_cloud_settings;
}

export async function readVoxMaster(profile: VoxMasterProfile) {
  if (!profile.referenceEnabled || !profile.reference)
    throw new VoxMasterReferenceError(VOX_MASTER_REQUIRED);
  try {
    const sample = await readVoxReference(profile.reference);
    if (createHash("sha256").update(sample.bytes).digest("hex") !== profile.reference)
      throw new VoxMasterReferenceError("The VoxCPM2 master reference checksum does not match.");
    return sample;
  } catch (error) {
    if (error instanceof VoxMasterReferenceError) throw error;
    throw new VoxMasterReferenceError("The approved VoxCPM2 master reference audio is missing.");
  }
}

export function voxMasterTranscript(profile: VoxMasterProfile, mode = profile.cloningMode) {
  if (mode === "reference") return "";
  if (!profile.referenceTranscript)
    throw new VoxMasterReferenceError(
      "Ultimate Cloning requires the exact master recording transcript.",
    );
  return profile.referenceTranscript;
}

export async function uploadVoxMaster(profile: VoxMasterProfile, signal: AbortSignal) {
  const transcript = voxMasterTranscript(profile);
  const sample = await readVoxMaster(profile);
  return {
    sample,
    transcript,
    reference: await uploadVoxReference(sample.bytes, sample.format, signal),
  };
}

export async function saveVoxCloudProfile(profile: VoxMasterProfile) {
  voxMasterTranscript(profile);
  await readVoxMaster(profile);
  const control = audioDb().from("lesson_mp3_control");
  const { data, error: readError } = await control
    .select("vox_cloud_settings")
    .eq("id", 1)
    .maybeSingle();
  if (readError || !data || !voxCloudConfigured(data.vox_cloud_settings))
    throw Error("VoxCPM2 Cloud API is disabled or its settings are unavailable.");
  const previous = data.vox_cloud_settings;
  const { data: saved, error } = await control
    .update({ vox_cloud_settings: { ...previous, masterProfile: profile } })
    .eq("id", 1)
    .eq("vox_cloud_settings", JSON.stringify(previous))
    .select("id")
    .maybeSingle();
  if (error || !saved) throw Error("Could not save VoxCPM2 settings. Refresh and try again.");
}

export async function uploadCloudReference(request: Request) {
  if (Number(request.headers.get("content-length")) > VOX_CLOUD_LIMIT_BYTES)
    throw Error("Reference audio must be at most 5 MB.");
  const bytes = await readAudioBytes(request, VOX_CLOUD_LIMIT_BYTES);
  const mp3 = request.headers.get("content-type") === "audio/mpeg";
  if (!mp3 && request.headers.get("content-type") !== "audio/wav")
    throw Error("Select a WAV or MP3 reference.");
  const duration = mp3 ? inspectMp3(bytes).duration : pcm16Wav(bytes).duration;
  if (duration < 1 || duration > 50) throw Error("Reference audio must be 1–50 seconds long.");
  const id = createHash("sha256").update(bytes).digest("hex");
  await upload(referencePath(id), bytes, mp3 ? "audio/mpeg" : "audio/wav");
  return id;
}
