export type AudioVersion = {
  id: string;
  clip_id: string;
  script_text?: string | null;
  script_hash: string;
  script_version: string;
  status: "queued" | "generating" | "pending" | "approved" | "rejected" | "failed";
  storage_path: string | null;
  raw_path: string | null;
  audio_deleted_at?: string | null;
  bytes: number;
  duration: number | null;
  voice: string;
  model: string | null;
  provider: string | null;
  format: string;
  created_at: string;
  last_error: string | null;
};
export type AudioCatalogRow = {
  id: string;
  grade: number;
  unit: number;
  lesson_id: string;
  section: string;
  segment_id: string;
  segment_order: number;
  script_hash: string;
  script_version: string;
  removed_from_lesson?: boolean;
  script_draft?: string | null;
  authored_script?: string | null;
  created_at?: string;
  approved_version: string | null;
};
export function audioJobLeaseExpired(
  job: { state: string; lease_until?: string | null },
  now = Date.now(),
) {
  return job.state === "running" && Date.parse(job.lease_until ?? "") <= now;
}

export type AudioJob = {
  id: string;
  version_id: string;
  clip_id: string;
  state: string;
  token: string;
  regenerate: boolean;
  attempts: number;
  asset_token?: string | null;
};
export const MAX_TEACHING_SCRIPT_CHARS = 20_000;
export const MAX_LEGACY_NARRATION_CHARS = 3_500;
export const MAX_MP3_UPLOAD_BYTES = 8 * 1024 * 1024;
export const AUDIO_BUCKET = "saya-owl-lesson-audio";
export const AUDIO_DELETE_MIGRATION_MESSAGE =
  "Deleting generated audio requires Audio Manager migration 0025.";

export class AudioDeletionUnavailableError extends Error {}

export type MacQueueScope = { grade: number; unit: number };
export const MAC_QUEUE_MIGRATION_MESSAGE =
  "Mac queue selection requires Audio Manager migration 0027.";
