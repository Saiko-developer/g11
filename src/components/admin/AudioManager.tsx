import { ClipBoardReview } from "@/components/classroom/ClipBoardReview";
import { readAudioResponse } from "@/lib/permanent-audio/response";
import { canGenerateTeachingScript, type GeneratedTeachingSkill } from "@/lib/classroom/teaching-script";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TutorVoxMonitoring } from "./TutorVoxMonitoring";
import { VoxCloudSettings } from "./VoxCloudSettings";
import { VOX_CLOUD_DEFAULTS, VOX_CLOUD_PROVIDER } from "@/lib/permanent-audio/vox-cloud-settings";
import { AudioQueueProgress } from "./AudioQueueProgress";
import { AudioMp3Upload } from "./AudioMp3Upload";
import { Button } from "@/components/ui/button";
import {
  AUDIO_DELETE_MIGRATION_MESSAGE,
  MAC_QUEUE_MIGRATION_MESSAGE,
  MAX_TEACHING_SCRIPT_CHARS,
  MAX_LEGACY_NARRATION_CHARS,
  type MacQueueScope,
  type AudioCatalogRow,
  type AudioVersion,
} from "@/lib/permanent-audio/types";
import type { ClipDisplayPosition } from "@/lib/permanent-audio/clip-order";
type Clip = AudioCatalogRow & Partial<ClipDisplayPosition> & {
  script: string;
  source: string;
  lessonTitle?: string;
  part?: { clip: number; number: number; total: number };
  editable?: boolean;
  teachingAudioPrepared?: boolean;
  pilot: boolean;
  legacyReady: boolean;
  versions: AudioVersion[];
  jobs: {
    version_id: string;
    state: string;
    engine?: string;
    progress?: number;
    attempts?: number;
    allow_generation?: boolean;
    lease_until?: string | null;
  }[];
};
type Data = {
  clips: Clip[];
  localEnabled?: boolean;
  voxCloudEnabled?: boolean;
  voxCloudProfile?: typeof VOX_CLOUD_DEFAULTS;
  macQueueScope?: MacQueueScope | null;
  audioDeletionAvailable?: boolean;
  requiredInRepository: number;
  stats: Record<string, number | string | null>;
  control: { blocked_until: string | null };
  archiveParts: Record<string, number>;
  unitArchiveParts: Record<string, number>;
};
function expiredCloudJob(c: Clip) {
  return (
    c.versions[0]?.status === "generating" &&
    c.jobs.some(
      (job) =>
        job.version_id === c.versions[0].id &&
        job.engine === VOX_CLOUD_PROVIDER &&
        job.state === "running" &&
        Date.parse(job.lease_until ?? "") <= Date.now(),
    )
  );
}
const isReviewedOrReady = (v: AudioVersion) =>
  ["pending", "approved", "rejected"].includes(v.status);
const hasMP3 = (v: AudioVersion) =>
  Boolean(v.storage_path && !v.audio_deleted_at && isReviewedOrReady(v));
const canDelete = (v: AudioVersion) =>
  Boolean((v.storage_path || v.raw_path) && isReviewedOrReady(v));
const deletedAudio = (clip: Clip) => clip.versions.find((version) => version.audio_deleted_at);
const approvedAudio = (clip: Clip) =>
  !clip.removed_from_lesson
    ? clip.versions.find(
        (v) =>
          v.id === clip.approved_version &&
          v.status === "approved" &&
          v.script_hash === clip.script_hash &&
          hasMP3(v),
      )
    : undefined;
function currentAudio(clip: Clip) {
  const latest = clip.versions[0];
  if (latest?.status === "pending" && hasMP3(latest)) return latest;
  return (
    approvedAudio(clip) ?? (latest?.status === "rejected" && hasMP3(latest) ? latest : undefined)
  );
}
function state(c: Clip) {
  const latest = c.versions[0];
  if (!latest?.audio_deleted_at) {
    if (expiredCloudJob(c)) return "failed";
    if (["queued", "generating", "pending", "failed"].includes(latest?.status))
      return latest.status;
  }
  if (approvedAudio(c)) return "approved";
  return latest?.status === "rejected" && hasMP3(latest) ? "rejected" : "missing";
}
function matchesStatus(clip: Clip, filter: string) {
  if (filter === "approved") return Boolean(approvedAudio(clip));
  if (filter === "deleted") return Boolean(deletedAudio(clip));
  return !filter || state(clip) === filter;
}
async function requestJson(path: string, init?: RequestInit) {
  let response = await fetch(path, init);
  const readOnly = !init?.method || init.method === "GET";
  if (readOnly && [502, 503, 504].includes(response.status) &&
      !response.headers.get("Content-Type")?.includes("application/json")) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    response = await fetch(path, init);
  }
  const data = await readAudioResponse(
    response, readOnly ? "Could not load Audio Manager." : "Audio operation failed.", !readOnly,
  );
  if (!response.ok) throw Error(data.error ?? "Audio operation failed");
  return data;
}
export function AudioManager({ teachingSkill }: { teachingSkill?: GeneratedTeachingSkill } = {}) {
  const [data, setData] = useState<Data | null>(null),
    [error, setError] = useState(""),
    [refreshError, setRefreshError] = useState(""),
    [busy, setBusy] = useState(false),
    [grade, setGrade] = useState(teachingSkill ? "12" : "11"),
    [unit, setUnit] = useState("1"),
    [lesson, setLesson] = useState(teachingSkill === "reading"
      ? "g12-u1-reading-split"
      : teachingSkill ? `g12-u1-${teachingSkill}` : "g11-u1-grammar-walkthrough"),
    [section, setSection] = useState(teachingSkill ?? "grammar"),
    [status, setStatus] = useState(teachingSkill ? "" : "pending"),
    [selected, setSelected] = useState<string[]>([]),
    [preview, setPreview] = useState(""),
    [previewVersion, setPreviewVersion] = useState(""),
    [message, setMessage] = useState(""),
    [page, setPage] = useState(0),
    [review, setReview] = useState<string[]>([]),
    [editing, setEditing] = useState<string | null>(null),
    [script, setScript] = useState("");
  const [chosenEngine, setEngine] = useState<"gemini" | "voxcpm2" | typeof VOX_CLOUD_PROVIDER | null>(null);
  const engine = chosenEngine ?? (teachingSkill && data?.voxCloudEnabled ? VOX_CLOUD_PROVIDER :
    teachingSkill && data?.localEnabled ? "voxcpm2" : "gemini");
  const [processingProvider, setProcessingProvider] = useState<typeof engine | null>(null);
  const [stoppingBatch, setStoppingBatch] = useState(false);
  const stopBatch = useRef(false);
  useEffect(
    () => () => {
      stopBatch.current = true;
    },
    [],
  );
  const local = engine === "voxcpm2" && data?.localEnabled === true;
  const cloud = engine === VOX_CLOUD_PROVIDER && data?.voxCloudEnabled === true;
  const [uploadClip, setUploadClip] = useState<string | null>(null);
  const [backup, setBackup] = useState<File | null>(null);
  const [backupReport, setBackupReport] = useState<{ file: string; status: string }[]>([]);
  const restoreBackup = async (apply: boolean) => {
    if (
      !backup ||
      (apply &&
        !window.confirm(
          "Restore matching files to private storage and make them available to signed-in students?",
        ))
    )
      return;
    setBusy(true);
    setError("");
    try {
      const result = await requestJson(`/api/audio-manager?backup=${apply ? "restore" : "check"}`, {
        method: "POST",
        body: backup,
        headers: { "Content-Type": "application/zip" },
      });
      setBackupReport(result.report);
      if (apply) await refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Backup could not be read");
    } finally {
      setBusy(false);
    }
  };
  const post = (
    action: string,
    ids: string[],
    script?: string,
    provider: typeof engine = "gemini",
  ) =>
    requestJson("/api/audio-manager", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        ids,
        script,
        confirmed: true,
        ...(provider !== "gemini" ? { engine: provider } : {}),
      }),
    });
  const refreshSequence = useRef(0);
  const refresh = useCallback(async () => {
    const requestId = ++refreshSequence.current;
    try {
      const snapshot = await requestJson("/api/audio-manager", { cache: "no-store" });
      if (requestId !== refreshSequence.current) return;
      setData(snapshot);
      setRefreshError("");
    } catch (e) {
      if (requestId === refreshSequence.current) setRefreshError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const activeClips = useMemo(
    () => data?.clips.filter((clip) => !clip.removed_from_lesson) ?? [],
    [data],
  );
  const scopedClips = useMemo(
    () =>
      activeClips.filter(
        (c) =>
          (!grade || c.grade === Number(grade)) &&
          (!unit || c.unit === Number(unit)) &&
          (!section ||
            (section === "classroom"
              ? c.source === "classroom" || Boolean(c.displayLessonId && c.displayLessonId !== c.lesson_id)
              : c.section === section)),
      ),
    [activeClips, grade, unit, section],
  );
  const lessonOptions = [
    ...new Map(
      scopedClips.map((c) => {
        const kind =
          c.lessonTitle ?? (c.source === "walkthrough" ? "Textbook walkthrough" : "AI classroom");
        const prefix = !grade || !unit ? `Grade ${c.grade} · Unit ${c.unit} · ` : "";
        const skill = !section || section === "classroom" ? `${c.section} · ` : "";
        const id = c.displayLessonId ?? c.lesson_id;
        const label = prefix + skill + (c.lessonTitle || id === c.lesson_id ? kind : "AI classroom");
        return [id, { value: id, label }] as const;
      }),
    ).values(),
  ].sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  const activeLesson = lessonOptions.some((option) => option.value === lesson) ? lesson : "";
  const filtered = useMemo(
    () => activeLesson
      ? scopedClips.filter((c) => (c.displayLessonId ?? c.lesson_id) === activeLesson)
      : scopedClips,
    [activeLesson, scopedClips],
  );
  const visible = filtered
    .filter((c) => matchesStatus(c, status))
    .sort(
      (a, b) =>
        a.grade - b.grade ||
        a.unit - b.unit ||
        (a.displayLessonId ?? a.lesson_id).localeCompare(
          b.displayLessonId ?? b.lesson_id, undefined, { numeric: true },
        ) ||
        (a.displayOrder ?? a.segment_order) - (b.displayOrder ?? b.segment_order) ||
        a.id.localeCompare(b.id),
    );
  const pageIndex = Math.min(page, Math.max(0, Math.ceil(visible.length / 10) - 1));
  const reviewIds = filtered.flatMap((c) =>
    c.versions[0]?.status === "pending" ? [c.versions[0].id] : [],
  );
  const selectedReview = reviewIds.filter((id) => review.includes(id));
  const routeToMac = (c: Clip, j: Clip["jobs"][number]) =>
    j.engine
      ? j.engine === "voxcpm2"
      : c.versions.find((v) => v.id === j.version_id)?.provider === "voxcpm2_local";
  const geminiQueue = filtered.filter((c) =>
    c.jobs.some(
      (j) => j.state === "queued" && !routeToMac(c, j) && j.engine !== VOX_CLOUD_PROVIDER,
    ),
  );
  const cloudQueue = filtered.filter((c) =>
    c.jobs.some((job) => job.engine === VOX_CLOUD_PROVIDER && job.state === "queued"),
  );
  const queue = (cloud ? cloudQueue : geminiQueue.filter((c) => c.pilot))
    .map((c) => c.id)
    .slice(0, 200);
  const providerName = local ? "VoxCPM2 Local" : cloud ? "VoxCPM2 Cloud" : "Gemini";
  const canMove = (clip: Clip) =>
    !clip.removed_from_lesson &&
    (local || cloud || clip.pilot) &&
    clip.jobs.some((job) => job.state === "queued" && job.engine && job.engine !== engine);
  const moveable = filtered
    .filter(canMove)
    .map((clip) => clip.id)
    .slice(0, 200);
  const localJobs = filtered.flatMap((c) => c.jobs.filter((j) => routeToMac(c, j)));
  const localQueued = localJobs.filter((j) => j.state === "queued").length;
  const macQueueScope = data?.macQueueScope;
  const macRunningClip = activeClips.find((clip) =>
    clip.jobs.some((job) => job.state === "running" && routeToMac(clip, job)),
  );
  const localRunning = macRunningClip?.jobs.find(
    (job) => job.state === "running" && routeToMac(macRunningClip, job),
  );
  const selectedMacUnit = grade && unit ? { grade: Number(grade), unit: Number(unit) } : null;
  const isMacUnitSelected =
    macQueueScope?.grade === selectedMacUnit?.grade &&
    macQueueScope?.unit === selectedMacUnit?.unit;

  const progress = { completed: 0, queued: 0, running: 0, failed: 0, workDone: 0 };
  let currentClip: string | undefined;
  let finalizationStage: string | undefined;
  const cloudRecovery = cloud
    ? filtered.filter(
        (clip) =>
          !clip.removed_from_lesson &&
          clip.versions[0]?.provider === VOX_CLOUD_PROVIDER &&
          (expiredCloudJob(clip) || clip.versions[0].status === "failed"),
      )
    : [];
  const recoveryClip = cloudRecovery.length === 1 ? cloudRecovery[0] : undefined;
  for (const clip of filtered) {
    if (clip.removed_from_lesson) continue;
    const latest = clip.versions[0];
    const job = latest && clip.jobs.find((item) => item.version_id === latest.id);
    if (!job || latest.audio_deleted_at || latest.status === "rejected") continue;
    const provider =
      job.engine ??
      (latest.provider === VOX_CLOUD_PROVIDER
        ? VOX_CLOUD_PROVIDER
        : routeToMac(clip, job)
          ? "voxcpm2"
          : "gemini");
    if (provider !== engine) continue;

    const reported = Math.max(0, Math.min(99, Number(job.progress) || 0));
    switch (expiredCloudJob(clip) ? "interrupted" : job.state) {
      case "complete":
        if (latest.status === "pending" || latest.status === "approved") {
          progress.completed++;
          progress.workDone++;
        } else {
          progress.failed++;
        }
        break;
      case "queued":
        progress.queued++;
        progress.workDone += reported / 100;
        break;
      case "running":
        progress.running++;
        if (provider === VOX_CLOUD_PROVIDER && reported >= 90) {
          finalizationStage =
            reported >= 99
              ? "Preparing MP3 for review"
              : reported >= 97
                ? "Saving MP3"
                : "Combining saved audio parts";
        }
        progress.workDone += reported / 100;
        currentClip ??= `Grade ${clip.grade} · Unit ${clip.unit} · Clip ${clip.displayOrder ?? clip.segment_order}${reported ? ` · ${reported}%` : ""}`;
        break;
      case "failed":
      case "interrupted":
        progress.failed++;
        progress.workDone += reported / 100;
        break;
    }
  }
  const processingQueue = processingProvider === engine;
  const pollInterval = processingProvider || progress.running > 0 ? 4000 : 15000;
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      await refresh();
      if (!stopped) timer = setTimeout(poll, pollInterval);
    };
    timer = setTimeout(poll, pollInterval);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [pollInterval, refresh]);

  const eligible = (clip: Clip) => local || cloud || clip.pilot;
  const canGenerate = (clip: Clip) =>
    eligible(clip) &&
    clip.teachingAudioPrepared !== false &&
    !clip.removed_from_lesson &&
    !expiredCloudJob(clip) &&
    !["queued", "generating", "pending"].includes(state(clip));
  const generationIds = filtered
    .filter((clip) => selected.includes(clip.id) && canGenerate(clip))
    .map((clip) => clip.id);
  const exactSection = Boolean(grade && unit && section && section !== "classroom");
  const queueCount = exactSection ? scopedClips.filter((clip) =>
    clip.jobs.some((job) => job.state === "queued"),
  ).length : 0;
  const missingIds = filtered
    .filter((clip) =>
      canGenerate(clip) &&
      (state(clip) === "missing" ||
        (state(clip) === "approved" && clip.script_draft && clip.source === "classroom" &&
          canGenerateTeachingScript(clip.grade, clip.unit, clip.section))) &&
      (status !== "deleted" || deletedAudio(clip)),
    )
    .map((clip) => clip.id);
  const sectionEnqueueIds = exactSection ? scopedClips.filter((clip) =>
    canGenerate(clip) &&
    !clip.jobs.some((job) => job.state === "queued") &&
    (state(clip) === "missing" || clip.script_draft ||
      (clip.versions[0]?.status === "rejected" && clip.jobs.some(
        (job) => job.version_id === clip.versions[0].id && job.state === "interrupted",
      ))),
  ).map((clip) => clip.id) : [];
  const processQueue = async () => {
    if (
      !window.confirm(
        cloud
          ? "Send the queued scripts and selected reference audio to the VoxCPM2 Space? Its public API has usage limits."
          : "Process the selected lesson queue? Missing WAV files may require TTS credits.",
      )
    )
      return;
    stopBatch.current = false;
    setStoppingBatch(false);
    setProcessingProvider(cloud ? VOX_CLOUD_PROVIDER : "gemini");
    setBusy(true);
    setError("");
    try {
      let skipped = 0;
      for (let i = 0; i < queue.length && !stopBatch.current; i++) {
        let result = await post(
          "process-selection",
          queue,
          undefined,
          cloud ? VOX_CLOUD_PROVIDER : "gemini",
        );
        const retryUntil = Date.now() + (cloud ? 8 * 60 * 1000 : 0);
        for (
          let retries = 0;
          !stopBatch.current &&
          result.state === "idle" &&
          result.retryInMs &&
          (retries === 0 || (cloud && Date.now() < retryUntil));
          retries++
        ) {
          setMessage("Waiting for the next provider slot…");
          await new Promise((resolve) => setTimeout(resolve, result.retryInMs));
          if (stopBatch.current) break;
          result = await post(
            "process-selection",
            queue,
            undefined,
            cloud ? VOX_CLOUD_PROVIDER : "gemini",
          );
        }
        await refresh();
        if (stopBatch.current) break;
        if (cloud && result.state === "failed") {
          skipped++;
        } else if (result.state !== "pending") {
          setMessage(
            result.message ?? "Queue paused. Check pacing or an active worker before resuming.",
          );
          return;
        }
        setMessage(
          `Processed ${i + 1} of ${queue.length} queued clips${skipped ? ` · ${skipped} failed and skipped` : ""}`,
        );
      }
      if (stopBatch.current) setMessage("Batch stopped. Remaining clips are still queued.");
    } catch (e) {
      await refresh();
      setError((e as Error).message);
    } finally {
      setProcessingProvider(null);
      setStoppingBatch(false);
      setBusy(false);
    }
  };
  const editAction = async (action: "save-script" | "queue-script", id: string) => {
    if (
      action === "queue-script" &&
      !window.confirm(
        local
          ? "Queue revised narration for your Mac?"
          : "Queue revised narration? This may use TTS credits.",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      await post(action, [id], script, action === "queue-script" ? engine : "gemini");
      await refresh();
      if (action === "queue-script") setEditing(null);
      setMessage(action === "save-script" ? "Draft saved" : "Revised narration queued");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const playable = visible.flatMap((clip) => {
    const version = status === "approved" ? approvedAudio(clip) : currentAudio(clip);
    return version ? [version.id] : [];
  });
  const previewIndex = playable.indexOf(previewVersion);
  const stats = useMemo(
    () => ({
      total: filtered.length,
      generated: filtered.filter(currentAudio).length,
      approved: filtered.filter(approvedAudio).length,
      missing: filtered.filter((c) => state(c) === "missing").length,
      failed: filtered.filter((c) => c.versions[0]?.status === "failed").length,
      queued: filtered.filter((c) => c.versions[0]?.status === "queued").length,
      generating: filtered.filter((c) => c.versions[0]?.status === "generating").length,
      pending: filtered.filter((c) => c.versions[0]?.status === "pending").length,
    }),
    [filtered],
  );
  const run = async (
    action: string,
    ids: string[] = [],
    confirmation: string | null = "Confirm this audio management action?",
    macQueueScope?: MacQueueScope | null,
  ) => {
    if (confirmation && !window.confirm(confirmation)) return;
    setBusy(true);
    setError("");
    setMessage("");
    if (action === "delete-audio" && ids.includes(previewVersion)) {
      setPreview("");
      setPreviewVersion("");
    }
    try {
      const result = await requestJson("/api/audio-manager", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          ids,
          confirmed: true,
          macQueueScope,
          ...((local || cloud) && ["enqueue", "regenerate", "move-queue"].includes(action)
            ? { engine }
            : {}),
        }),
      });
      setMessage(
        result.message ??
          (action === "resume" && cloud
            ? "Saved-audio recovery queued. Click Process VoxCPM2 Cloud Queue to recover it."
            : `Audio action: ${result.state ?? result.action ?? "catalog registered"}`),
      );
      await refresh();
      if (action === "delete-audio") {
        setStatus("deleted");
        setPage(0);
      }
      setSelected([]);
      setReview([]);
    } catch (e) {
      if (action === "delete-audio" || action === "move-queue") await refresh();
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const enqueueMissing = async (ids: string[]) => {
    if (busy || !ids.length || !window.confirm(
      `Enqueue ${ids.length} clips for ${providerName}? Confirm you reviewed their scripts.`,
    )) return;
    setBusy(true);
    setError("");
    setMessage("");
    let queued = 0;
    try {
      // Keep each request short even for sections with hundreds of scripts.
      for (let offset = 0; offset < ids.length; offset += 8) {
        const batch = ids.slice(offset, offset + 8);
        await post("enqueue", batch, undefined, engine);
        queued += batch.length;
        setMessage(`Queued ${queued} of ${ids.length} clips.`);
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not enqueue clips.");
    } finally {
      await refresh();
      setBusy(false);
    }
  };
  async function pullStudioMp3(id:string){
    if(!window.confirm("Import the matching approved Studio MP3 into Academy for review?"))return;
    setBusy(true);
    setError("");
    try {
      await requestJson("/api/audio-manager?mp3=studio&clip="+encodeURIComponent(id),{
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({confirmed:true}),
      });
      await refresh();
      setMessage("Studio MP3 imported. Review it in Academy before approving playback.");
    } catch(error) {
      setError(error instanceof Error ? error.message : "Studio transfer unavailable");
    } finally {setBusy(false);}
  }
  const dequeue = async (clip?: Clip) => {
    const scope = clip
      ? { grade: clip.grade, unit: clip.unit, section: clip.section }
      : { grade: Number(grade), unit: Number(unit), section };
    if (busy || (!clip && !exactSection) || !window.confirm(
      clip ? "Remove this clip from the queue?" :
        `Remove queued clips from Grade ${grade}, Unit ${unit}, ${section}? Jobs already running will continue.`,
    )) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await requestJson("/api/audio-manager", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "dequeue", lesson: scope, ids: clip ? [clip.id] : [], confirmed: true }),
      });
      setMessage(result.message);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not remove queued clips.");
    } finally {
      await refresh();
      setBusy(false);
    }
  };
  const deleteSectionAudio = async () => {
    const scope = { grade: Number(grade), unit: Number(unit), section };
    if (busy || !grade || !unit || !section || section === "classroom") return;
    setBusy(true);
    setError("");
    setMessage("");
    let deleted = 0;
    const failures: string[] = [];
    const request = (action: string, ids?: string[]) => requestJson("/api/audio-manager", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, lesson: scope, ...(ids && { ids, confirmed: true }) }),
    });
    try {
      const { ids } = (await request("list-section-audio-deletion")) as { ids: string[] };
      if (!ids.length) {
        setMessage("This section has no generated audio files to delete.");
        return;
      }
      if (!window.confirm(
        `Permanently delete ${ids.length} saved audio versions in Grade ${grade}, Unit ${unit}, ${section}? This includes approved recordings across all lessons in the section. Students will lose access to these recordings. Scripts and whiteboard notes are kept.`,
      )) return;
      if (ids.includes(previewVersion)) {
        setPreview("");
        setPreviewVersion("");
      }
      for (let offset = 0; offset < ids.length; offset += 8) {
        const result = await request("delete-section-audio", ids.slice(offset, offset + 8));
        deleted += result.deleted;
        failures.push(...result.failures.map((failure: { error: string }) => failure.error));
      }
    } catch (failure) {
      failures.push(failure instanceof Error ? failure.message : "Section audio deletion failed.");
    } finally {
      if (deleted || failures.length) await refresh();
      if (deleted) {
        setSelected([]);
        setReview([]);
        setPage(0);
        setMessage(`Deleted ${deleted} saved audio version${deleted === 1 ? "" : "s"}.`);
      }
      if (failures.length) setError(failures[0]);
      setBusy(false);
    }
  };
  const unitDownloadParts = grade && unit ? (data?.unitArchiveParts[`${grade}-${unit}`] ?? 0) : 0;
  const gradeDownloadParts = grade && !unit ? (data?.archiveParts[grade] ?? 0) : 0;
  const file = async (path: string, previewOnly = false) => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(path);
      if (!response.ok) {
        const body = await readAudioResponse(response, "Download failed.");
        throw Error(body.error ?? "Download failed");
      }
      const blob = await response.blob(),
        url = URL.createObjectURL(blob);
      if (previewOnly) {
        setPreview(url);
        setPreviewVersion(new URL(path, window.location.origin).searchParams.get("version") ?? "");
        return;
      }
      const name =
        response.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ??
        "lesson-audio.mp3";
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.rel = "noopener";
      a.click();
      setMessage(`Download started: ${name}. Check your Downloads folder.`);
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const select = (id: string) =>
    setSelected((items) =>
      items.includes(id)
        ? items.filter((x) => x !== id)
        : items.length < 5
          ? [...items, id]
          : items,
    );
  const filter = (
    label: string,
    value: string,
    set: (v: string) => void,
    options: { value: string; label: string }[],
  ) => (
    <label className="space-y-1 text-sm">
      <span className="block font-medium">{label}</span>
      <select
        className="w-full rounded-lg border bg-background p-2"
        value={value}
        onChange={(e) => {
          set(e.target.value);
          setSelected([]);
          setPage(0);
        }}
      >
        <option value="">All</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
  const approved = filtered.filter(approvedAudio).length;
  return (
    <section className="space-y-5" aria-label="Audio Manager">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold">Permanent MP3 Audio Library</h2>
          <p className="text-sm text-muted-foreground">
            Grades 10–12 · Units 1–12. Grade 12 grammar audio is available in this library.
          </p>
        </div>
        <Button variant="outline" disabled={busy} onClick={() => {
          setError("");
          void refresh();
        }}>
          Refresh
        </Button>
      </div>
      {(error || refreshError) && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"
        >
          {error || refreshError}
        </p>
      )}
      {data?.audioDeletionAvailable === false && (
        <p className="text-sm text-muted-foreground">{AUDIO_DELETE_MIGRATION_MESSAGE}</p>
      )}
      {message && (
        <p role="status" className="rounded-xl bg-primary/5 p-3 text-sm">
          {message}
        </p>
      )}
      {busy && !processingQueue && (
        <div role="status" className="flex items-center gap-3 text-sm">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          Processing audio action…
        </div>
      )}
      {data && (
        <p className="text-xs text-muted-foreground">
          Registered clips: {activeClips.length} / {data.requiredInRepository} active catalog clips. Register the catalog before generating.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {filter(
          "Grade",
          grade,
          (value) => {
            setGrade(value);
            setLesson("");
          },
          [10, 11, 12].map((n) => ({ value: String(n), label: `Grade ${n}` })),
        )}
        {filter(
          "Unit",
          unit,
          (value) => {
            setUnit(value);
            setLesson("");
          },
          Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `Unit ${i + 1}` })),
        )}
        {filter(
          "Section",
          section,
          (value) => {
            setSection(value);
            setLesson("");
          },
          ["reading", "grammar", "vocabulary", "listening", "speaking", "writing", "classroom"].map((s) => ({
            value: s,
            label: s,
          })),
        )}
        {lessonOptions.length > 1 && filter("Lesson", activeLesson, setLesson, lessonOptions)}
        {filter(
          "Status",
          status,
          setStatus,
          [
            "missing",
            "queued",
            "generating",
            "pending",
            "approved",
            "rejected",
            "failed",
            "deleted",
          ].map((s) => ({
            value: s,
            label: s === "pending" ? "Pending review" : s === "deleted" ? "Deleted audio" : s,
          })),
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        {Object.entries(stats).map(([label, value]) => (
          <div key={label} className="rounded-xl border bg-card p-3">
            <p className="text-xs capitalize text-muted-foreground">{label}</p>
            <p className="text-2xl font-semibold">{value}</p>
          </div>
        ))}
      </div>
      <div className="space-y-1">
        <p className="text-sm">
          Approved {approved} / {filtered.length} registered clips
        </p>
        <progress
          className="h-2 w-full accent-teal-700"
          max={Math.max(1, filtered.length)}
          value={approved}
        />
      </div>
      <section aria-label="Downloads" className="space-y-3 rounded-xl border bg-card p-4">
        <h3 className="font-semibold">Download approved audio</h3>
        <p className="text-sm text-muted-foreground">
          {!grade
            ? "Select a grade to see available downloads."
            : !data
              ? "Checking available downloads…"
              : unit
                ? unitDownloadParts === 0
                  ? `Grade ${grade} · Unit ${unit} has no approved MP3s to download yet. Approve clips in Review first.`
                  : `Grade ${grade} · Unit ${unit}. ZIP includes approved audio from this unit only.`
                : gradeDownloadParts
                  ? `Full Grade ${grade} backup. Select a specific unit above for its ZIP.`
                  : `Grade ${grade} has no approved MP3s to download yet.`}
        </p>
        {unitDownloadParts > 1 && (
          <p className="text-sm">Download all {unitDownloadParts} parts for the full unit.</p>
        )}
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: unitDownloadParts }, (_, part) => (
            <Button
              key={part}
              disabled={busy}
              onClick={() =>
                void file(`/api/audio-manager?format=zip&grade=${grade}&unit=${unit}&part=${part}`)
              }
            >
              {unitDownloadParts === 1
                ? `Download Unit ${unit} ZIP`
                : `Download part ${part + 1} of ${unitDownloadParts}`}
            </Button>
          ))}
        </div>
        {grade && unit && (
          <p className="text-xs text-muted-foreground">For a full grade backup, set Unit to All.</p>
        )}
        {gradeDownloadParts > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer">Download a full grade backup</summary>
            <p className="mt-2 text-muted-foreground">
              Includes all approved audio in Grade {grade}. Save every part.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {Array.from({ length: gradeDownloadParts }, (_, part) => (
                <Button
                  key={part}
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void file(`/api/audio-manager?format=zip&grade=${grade}&part=${part}`)
                  }
                >
                  Grade {grade} ZIP
                  {gradeDownloadParts > 1 ? ` · part ${part + 1} of ${gradeDownloadParts}` : ""}
                </Button>
              ))}
            </div>
          </details>
        )}
      </section>
      {!unit && (
        <p className="text-sm text-muted-foreground">
          Choose a unit to prepare or process its queue.
        </p>
      )}
      {(data?.localEnabled || data?.voxCloudEnabled) && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
          <label className="flex items-center gap-2">
            Voice provider
            <select
              className="rounded-md border bg-background p-2"
              value={engine}
              onChange={(event) => {
                const provider = event.target.value;
                setEngine(
                  provider === "voxcpm2" || provider === VOX_CLOUD_PROVIDER ? provider : "gemini",
                );
                setSelected([]);
              }}
            >
              <option value="gemini">Gemini</option>
              {data?.localEnabled && <option value="voxcpm2">VoxCPM2 Local</option>}
              {data?.voxCloudEnabled && (
                <option value={VOX_CLOUD_PROVIDER}>VoxCPM2 Cloud API</option>
              )}
            </select>
          </label>
          <span role="status">
            {localQueued} VoxCPM2 queued · {geminiQueue.length} Gemini queued
            {data?.voxCloudEnabled && ` · ${cloudQueue.length} VoxCPM2 Cloud queued`}
            {macRunningClip &&
              localRunning &&
              " · Mac working on Grade " +
                macRunningClip.grade +
                " · Unit " +
                macRunningClip.unit +
                " (" +
                (localRunning.progress ?? 0) +
                "% of job stages)"}
          </span>
          {cloud && (
            <VoxCloudSettings
              saved={data?.voxCloudProfile ?? VOX_CLOUD_DEFAULTS}
              requestJson={requestJson}
              onSaved={refresh}
            />
          )}
          {data?.voxCloudEnabled && <TutorVoxMonitoring requestJson={requestJson} />}
          {local &&
            (macQueueScope === undefined ? (
              <p className="w-full text-muted-foreground">{MAC_QUEUE_MIGRATION_MESSAGE}</p>
            ) : (
              <div className="flex w-full flex-wrap items-center gap-2 border-t pt-3">
                <p role="status">
                  {macQueueScope
                    ? "Mac queue target · Grade " +
                      macQueueScope.grade +
                      " · Unit " +
                      macQueueScope.unit
                    : "Mac queue paused"}
                </p>
                <Button
                  size="sm"
                  disabled={busy || !selectedMacUnit || isMacUnitSelected}
                  onClick={() => void run("set-mac-queue-scope", [], null, selectedMacUnit)}
                >
                  Process this unit on Mac
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || !macQueueScope}
                  onClick={() => void run("set-mac-queue-scope", [], null, null)}
                >
                  Pause Mac queue
                </Button>
                <p className="basis-full text-xs text-muted-foreground">
                  Keep the Mac companion running. The selected grade and unit apply to the next
                  clip. Any clip already rendering can finish.
                </p>
              </div>
            ))}
          {moveable.length > 0 && (
            <Button
              type="button"
              variant="outline"
              disabled={busy || !unit}
              onClick={() =>
                void run(
                  "move-queue",
                  moveable,
                  `Move these ${moveable.length} queued clips to ${providerName}? This may require fresh generation.`,
                )
              }
            >
              Move {moveable.length} queued to {providerName}
            </Button>
          )}
        </div>
      )}
      <div className="sticky top-0 z-10 flex flex-wrap gap-2 border-b bg-background py-3">
        <Button
          disabled={busy || local || !unit || !queue.length}
          onClick={() => void processQueue()}
        >
          Process {cloud ? "VoxCPM2 Cloud" : "Gemini"} Queue ({queue.length})
        </Button>
        <Button
          disabled={busy || !selectedReview.length}
          onClick={() =>
            void run("approve", selectedReview, "Approve the selected reviewed MP3 files?")
          }
        >
          Approve selected ({selectedReview.length})
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() =>
            void run(
              "register",
              [],
              "Register the current fixed-script catalog in the database? This does not generate audio or change scripts.",
            )
          }
        >
          Register / update catalog
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={busy || !data || !grade || !unit || !section || section === "classroom" ||
            data.audioDeletionAvailable === false}
          title="Choose one grade, unit and section"
          onClick={() => void deleteSectionAudio()}
        >
          Delete all generated audio in section
        </Button>
        <Button
          disabled={busy || !unit || !missingIds.length}
          title={
            unit
              ? `${missingIds.length} missing clips can be queued for ${providerName}`
              : "Select one unit to prepare its missing audio"
          }
          onClick={() => void enqueueMissing(missingIds)}
        >
          Prepare missing audio
        </Button>
        <Button type="button" variant="outline"
          disabled={busy || !sectionEnqueueIds.length}
          onClick={() => void enqueueMissing(sectionEnqueueIds)}>
          Enqueue section ({sectionEnqueueIds.length})
        </Button>
        <Button variant="outline" disabled={busy || !exactSection || !queueCount}
          onClick={() => void dequeue()}>
          Remove section from queue ({queueCount})
        </Button>
        <Button
          disabled={busy || !generationIds.length}
          onClick={() =>
            void run(
              "enqueue",
              generationIds,
              local
                ? "Queue selected clips for your Mac? Confirm you reviewed the fixed scripts."
                : "Queue selected clips? Confirm you reviewed the scripts. Unedited clips can reuse cached WAVs. Updated scripts require new audio and may use provider credits.",
            )
          }
        >
          Generate selected ({generationIds.length}/5)
        </Button>
        <Button
          variant="outline"
          disabled={busy || !generationIds.length}
          onClick={() =>
            void run(
              "regenerate",
              generationIds,
              local
                ? "Queue replacement versions for your Mac? Existing approved audio plays until you approve a replacement."
                : "Create NEW audio versions and spend provider credits? Existing approved audio stays published until the replacement is approved.",
            )
          }
        >
          Regenerate selected
        </Button>
      </div>
      <AudioQueueProgress
        provider={cloud ? "VoxCPM2 Cloud" : local ? "VoxCPM2 Local" : "Gemini"}
        {...progress}
        processing={processingQueue}
        currentClip={currentClip}
        finalizationStage={finalizationStage}
        stopping={stoppingBatch && processingQueue}
      >
        {processingQueue && (
          <Button
            size="sm"
            variant="outline"
            disabled={stoppingBatch}
            onClick={() => {
              stopBatch.current = true;
              setStoppingBatch(true);
            }}
          >
            {stoppingBatch ? "Stopping batch…" : "Stop after current clip"}
          </Button>
        )}
        {recoveryClip && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void run("resume", [recoveryClip.versions[0].id], null)}
          >
            Recover saved audio
          </Button>
        )}
        {cloudRecovery.length > 1 && status !== "failed" && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setStatus("failed");
              setPage(0);
            }}
          >
            View interrupted clips
          </Button>
        )}
      </AudioQueueProgress>
      {data?.control?.blocked_until && Date.parse(data.control.blocked_until) > Date.now() && (
        <p className="rounded-lg border p-3 text-sm">
          Gemini generation paused until {new Date(data.control.blocked_until).toLocaleString()}.
          Stored playback and downloads remain available.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        {local
          ? "The Mac companion processes queued jobs in lesson order. Resume checks stored WAVs. Retry allows the Mac to render again."
          : cloud
            ? "The Cloud queue processes one job at a time. Resume checks saved audio. Retry can send new requests."
            : "Jobs are stored in the database. A scheduled server worker is required for unattended batches. Resume checks stored files only. Gemini retries can spend credits."}{" "}
        Preview, approval, download and replay use stored files.
      </p>
      <div className="flex flex-wrap gap-2" aria-label="Clip status">
        {[
          ["pending", "Review"],
          ["approved", "Approved"],
          ["deleted", "Deleted audio"],
          ["queued", "Queue"],
          ["failed", "Failed"],
          ["", "All"],
        ].map(([key, label]) => (
          <Button
            key={label}
            size="sm"
            variant={status === key ? "default" : "outline"}
            onClick={() => {
              setStatus(key);
              setPage(0);
            }}
          >
            {label} ({key ? filtered.filter((c) => matchesStatus(c, key)).length : filtered.length})
          </Button>
        ))}
        {status === "pending" && reviewIds.length > 0 && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setReview(selectedReview.length === reviewIds.length ? [] : reviewIds)}
          >
            {selectedReview.length === reviewIds.length
              ? "Clear review selection"
              : "Select all for review"}
          </Button>
        )}
      </div>
      {!visible.length && <p className="text-sm text-muted-foreground">No clips in this view.</p>}
      <div className="space-y-2">
        {visible.slice(pageIndex * 10, pageIndex * 10 + 10).map((clip) => {
          const latest = clip.versions[0],
            published = approvedAudio(clip),
            asset = status === "approved" ? published : currentAudio(clip),
            deleted = deletedAudio(clip);
          const job = clip.jobs.find((item) => item.version_id === latest?.id);
          const providerLabel =
            (job?.engine ?? latest?.provider) === VOX_CLOUD_PROVIDER
              ? "VoxCPM2 Cloud API"
              : latest?.provider === "manual_upload"
                ? "Uploaded MP3"
                : job
                  ? routeToMac(clip, job)
                    ? "VoxCPM2 Local"
                    : "Gemini"
                  : undefined;
          const lastScript = clip.versions.find((v) => v.script_text)?.script_text;
          const deleteTarget =
            asset ??
            (latest && canDelete(latest)
              ? latest
              : clip.versions.find((v) => v.audio_deleted_at && canDelete(v)));
          const active = ["queued", "generating", "pending"].includes(state(clip));
          const deleteButton = (v: AudioVersion) => (
            <Button
              size="sm"
              variant="outline"
              disabled={busy || data?.audioDeletionAvailable === false}
              onClick={() =>
                void run(
                  "delete-audio",
                  [v.id],
                  v.id === published?.id
                    ? "Permanently delete this approved recording and its saved audio files? The script stays available for regeneration."
                    : "Permanently delete this version's saved audio files? The script stays available for regeneration.",
                )
              }
            >
              {v.audio_deleted_at
                ? "Retry audio deletion"
                : v.id === published?.id
                  ? "Delete approved audio"
                  : "Delete generated audio"}
            </Button>
          );
          return (
            <article key={clip.id} className="rounded-lg border bg-card px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={
                      latest?.status === "pending"
                        ? review.includes(latest.id)
                        : selected.includes(clip.id)
                    }
                    disabled={busy || clip.removed_from_lesson || (latest?.status !== "pending" && !canGenerate(clip))}
                    onChange={() =>
                      latest?.status === "pending"
                        ? setReview((ids) =>
                            ids.includes(latest.id)
                              ? ids.filter((id) => id !== latest.id)
                              : [...ids, latest.id],
                          )
                        : select(clip.id)
                    }
                  />
                  {clip.displayLessonId ?? clip.lesson_id} · {clip.displayOrder ?? clip.segment_order}
                  {clip.part &&
                    ` · Original clip ${clip.part.clip}, part ${clip.part.number}/${clip.part.total}`}
                </label>
                <span className="rounded-full bg-primary/5 px-3 py-1 text-xs">
                  {state(clip) === "missing" && deleted ? "Audio deleted" : state(clip)}
                  {providerLabel && active
                    ? " · " + providerLabel
                    : !clip.pilot && latest?.provider !== "manual_upload"
                      ? data?.localEnabled
                        ? " · VoxCPM2 Local"
                        : " · inventory only"
                      : ""}
                </span>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {providerLabel === "VoxCPM2 Local" && active
                  ? "VoxCPM2 Burmese Teacher"
                  : (latest?.voice ?? (local ? "VoxCPM2 Burmese Teacher" : "Puck"))}{" "}
                · {clip.script_version} · WAV cache index:{" "}
                {clip.legacyReady ? "ready (validated on reuse)" : "not marked ready"}
              </p>
              {deleted && !published && (
                <p className="mt-2 text-xs text-muted-foreground">
                  {canDelete(deleted)
                    ? "Audio unpublished. File deletion can be retried."
                    : "A previous recording was deleted. The script is still available."}
                </p>
              )}
              <details className="mt-2 text-sm">
                <summary>Script and details</summary>
                {clip.teachingAudioPrepared === false && (
                  <p className="mt-2 text-muted-foreground">Approve the script and choose Prepare Audio in Teaching Setup.</p>
                )}
                {(clip.editable ?? (clip.pilot && clip.source === "walkthrough")) && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      setEditing(clip.id);
                      setScript(clip.script_draft ?? lastScript ?? clip.script);
                    }}
                  >
                    Edit script
                  </Button>
                )}
                {clip.pilot && clip.source === "walkthrough" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        "remove-script",
                        [clip.id],
                        "Skip this narration in the student lesson? The file and history are kept.",
                      )
                    }
                  >
                    Remove from lesson
                  </Button>
                )}
                {editing === clip.id && (
                  <div className="space-y-2">
                    <textarea
                      aria-label="Teaching narration draft"
                      aria-describedby="audio-manager-script-length"
                      className="w-full rounded border bg-background p-2"
                      rows={6}
                      value={script}
                      onChange={(e) => setScript(e.target.value)}
                    />
                    <p
                      id="audio-manager-script-length"
                      className={
                        script.trim().length > MAX_TEACHING_SCRIPT_CHARS
                          ? "text-destructive"
                          : "text-muted-foreground"
                      }
                    >
                      {script.trim().length.toLocaleString()} /{" "}
                      {MAX_TEACHING_SCRIPT_CHARS.toLocaleString()} characters
                    </p>
                    {script.trim().length > MAX_LEGACY_NARRATION_CHARS && (
                      <p className="text-muted-foreground">
                        Select VoxCPM2 Cloud to generate scripts over{" "}
                        {MAX_LEGACY_NARRATION_CHARS.toLocaleString()} characters.
                      </p>
                    )}
                    <Button
                      disabled={
                        busy || !script.trim() || script.trim().length > MAX_TEACHING_SCRIPT_CHARS
                      }
                      onClick={() => void editAction("save-script", clip.id)}
                    >
                      Save draft
                    </Button>
                    <Button
                      disabled={
                        busy ||
                        !!clip.removed_from_lesson ||
                        !clip.script_draft ||
                        (!cloud && script.trim().length > MAX_LEGACY_NARRATION_CHARS) ||
                        script.trim().length > MAX_TEACHING_SCRIPT_CHARS ||
                        script.trim() !== clip.script_draft
                      }
                      onClick={() => void editAction("queue-script", clip.id)}
                    >
                      Queue updated audio
                    </Button>
                    <Button variant="ghost" onClick={() => setEditing(null)}>
                      Close
                    </Button>
                  </div>
                )}
                {clip.script_draft && (
                  <p className="mt-2 text-sm font-medium text-primary">
                    Saved script · used for the next generation
                  </p>
                )}
                <p className="mt-2 whitespace-pre-wrap leading-relaxed">
                  {clip.script_draft ?? lastScript ?? clip.script}
                </p>
              </details>
              {latest?.status === "pending" && latest.provider === "manual_upload" && (
                <details className="mt-2 text-sm">
                  <summary>Script matched to this MP3</summary>
                  <p className="mt-2 whitespace-pre-wrap leading-relaxed">{latest.script_text}</p>
                </details>
              )}
              {uploadClip === clip.id && (
                <AudioMp3Upload
                  clipId={clip.id}
                  grade={clip.grade}
                  requestJson={requestJson}
                  onCancel={() => setUploadClip(null)}
                  onUploaded={async () => {
                    setUploadClip(null);
                    setStatus("pending");
                    setPage(0);
                    setMessage("MP3 uploaded and ready for review");
                    await refresh();
                  }}
                />
              )}
              {expiredCloudJob(clip) && (
                <p className="mt-2 text-sm text-destructive">
                  Generation was interrupted. Recover the saved parts before retrying.
                </p>
              )}
              {latest?.last_error && (
                <p className="mt-2 text-sm text-destructive">{latest.last_error}</p>
              )}
              {clip.grade!==12 && clip.id.startsWith("classroom-") && !clip.removed_from_lesson &&
                <ClipBoardReview clip={clip.id} studio={false} />}
              <div className="mt-3 flex flex-wrap gap-2">
                {asset && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void file(`/api/audio-manager?version=${asset.id}`, true)}
                  >
                    Preview MP3
                  </Button>
                )}
                {!clip.removed_from_lesson && !active && uploadClip !== clip.id && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || clip.teachingAudioPrepared === false}
                    onClick={() => setUploadClip(clip.id)}
                  >
                    Upload MP3
                  </Button>
                )}
                <details className="self-center text-xs"><summary>Clip ID</summary><code className="break-all">{clip.id}</code></details>
                {!clip.approved_version && !clip.removed_from_lesson && !active && (
                  <Button size="sm" variant="outline" disabled={busy || clip.teachingAudioPrepared === false}
                    onClick={()=>void pullStudioMp3(clip.id)}>Import approved Studio MP3</Button>
                )}
                {eligible(clip) && !clip.removed_from_lesson && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || !canGenerate(clip)}
                    onClick={() =>
                      void run(
                        "regenerate",
                        [clip.id],
                        local
                          ? "Queue the saved script for regeneration on your Mac?"
                          : "Regenerate audio from the saved script? This may use TTS credits.",
                      )
                    }
                  >
                    Regenerate audio
                  </Button>
                )}
                {clip.jobs.some((job) => job.state === "queued") && (
                  <Button size="sm" variant="outline" disabled={busy}
                    onClick={() => void dequeue(clip)}>
                    Remove from queue
                  </Button>
                )}
                {canMove(clip) && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        "move-queue",
                        [clip.id],
                        `Move this queued clip to ${providerName}? This may require fresh generation.`,
                      )
                    }
                  >
                    Move clip to {providerName}
                  </Button>
                )}
                {deleteTarget && deleteButton(deleteTarget)}
                {published && published.id !== deleteTarget?.id && deleteButton(published)}
                {latest?.status === "pending" && (
                  <>
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          "approve",
                          [latest.id],
                          clip.grade === 12
                            ? "Approve this MP3 for library downloads? Listen to the complete clip first."
                            : "Approve this MP3 for student playback? Please listen to the complete clip first.",
                        )
                      }
                    >
                      Approve
                    </Button>
                  </>
                )}
                {published && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void file(`/api/audio-manager?version=${published.id}&download=1`)
                    }
                  >
                    Download MP3
                  </Button>
                )}
                {latest && state(clip) === "failed" && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          "resume",
                          [latest.id],
                          "Resume using stored audio only? No new TTS request will be issued.",
                        )
                      }
                    >
                      Resume stored audio
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          "retry",
                          [latest.id],
                          latest.provider === "voxcpm2_local"
                            ? "Retry failed audio using your Mac? Start the companion to process it."
                            : latest.provider === VOX_CLOUD_PROVIDER
                              ? "Retry this VoxCPM2 Cloud job? Any missing parts may require new Hugging Face requests."
                              : "Retry failed audio? Check provider quota first. This authorizes a new paid request if no stored file can be recovered.",
                        )
                      }
                    >
                      Retry failed audio
                    </Button>
                  </>
                )}
              </div>
              {(clip.versions.length > 1 ||
                deleted ||
                (clip.versions.length === 1 && !asset && hasMP3(latest))) && (
                <details className="mt-3 text-xs">
                  <summary>Version history / restore</summary>
                  {clip.versions.map((v) => (
                    <div key={v.id} className="mt-2 flex flex-wrap items-center gap-2">
                      <span>
                        {v.created_at} ·{" "}
                        {v.audio_deleted_at
                          ? canDelete(v)
                            ? "Deletion pending"
                            : "Audio deleted"
                          : v.status}{" "}
                        · {v.voice} · {v.bytes} bytes
                      </span>
                      {hasMP3(v) && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void file(`/api/audio-manager?version=${v.id}`, true)}
                        >
                          Listen
                        </Button>
                      )}
                      {hasMP3(v) && v.status === "approved" && v.id !== clip.approved_version && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void run(
                              "approve",
                              [v.id],
                              "Restore this previously approved audio version?",
                            )
                          }
                        >
                          Restore
                        </Button>
                      )}
                      {v.id !== deleteTarget?.id &&
                        v.id !== published?.id &&
                        canDelete(v) &&
                        deleteButton(v)}
                    </div>
                  ))}
                </details>
              )}
            </article>
          );
        })}
      </div>
      {preview && (
        <div className="sticky bottom-0 z-20 flex flex-wrap items-center gap-2 rounded-lg border bg-background p-2">
          <Button
            size="sm"
            variant="outline"
            disabled={busy || previewIndex < 1}
            onClick={() =>
              void file(`/api/audio-manager?version=${playable[previewIndex - 1]}`, true)
            }
          >
            Previous clip
          </Button>
          <audio
            className="min-w-48 flex-1"
            controls
            src={preview}
            aria-label="Admin audio preview"
          />
          <Button
            size="sm"
            variant="outline"
            disabled={busy || previewIndex < 0 || previewIndex + 1 >= playable.length}
            onClick={() =>
              void file(`/api/audio-manager?version=${playable[previewIndex + 1]}`, true)
            }
          >
            Next clip
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPreview("")}>
            Close player
          </Button>
        </div>
      )}
      {visible.length > 10 && (
        <div className="flex items-center gap-3">
          <Button variant="outline" disabled={!pageIndex} onClick={() => setPage(pageIndex - 1)}>
            Previous page
          </Button>
          <span>
            {pageIndex * 10 + 1}–{Math.min(visible.length, (pageIndex + 1) * 10)} of{" "}
            {visible.length}
          </span>
          <Button
            variant="outline"
            disabled={(pageIndex + 1) * 10 >= visible.length}
            onClick={() => setPage(pageIndex + 1)}
          >
            Next page
          </Button>
        </div>
      )}
      <section className="space-y-3 rounded-xl border p-4">
        <h3 className="font-semibold">Restore approved audio backup</h3>
        <p className="text-sm text-muted-foreground">
          Use an original Unit or Grade ZIP above. Check each ZIP part before restoring it. Existing
          approvals are kept.
        </p>
        <label className="block text-sm">
          Audio Manager ZIP
          <input
            className="block max-w-full"
            type="file"
            accept=".zip,application/zip"
            disabled={busy}
            onChange={(e) => {
              setBackup(e.target.files?.[0] ?? null);
              setBackupReport([]);
            }}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={busy || !backup}
            onClick={() => void restoreBackup(false)}
          >
            Check backup
          </Button>
          <Button
            disabled={busy || !backupReport.some((row) => row.status === "ready")}
            onClick={() => void restoreBackup(true)}
          >
            Restore matching audio
          </Button>
        </div>
        {backupReport.length > 0 && (
          <div role="status" className="text-sm">
            <p>
              {backupReport.filter((row) => row.status === "ready").length} ready ·{" "}
              {backupReport.filter((row) => row.status === "Imported").length} imported ·{" "}
              {backupReport.filter((row) => !["ready", "Imported"].includes(row.status)).length}{" "}
              skipped or failed
            </p>
            <details>
              <summary>File results</summary>
              <ul className="max-h-52 overflow-auto break-all">
                {backupReport.map((row) => (
                  <li key={row.file}>
                    {row.file} · {row.status}
                  </li>
                ))}
              </ul>
            </details>
          </div>
        )}
      </section>
      {data && (
        <section className="rounded-xl border p-4">
          <h3 className="font-semibold">Usage monitoring</h3>
          <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            {Object.entries(data.stats).map(([key, value]) => (
              <p key={key}>
                <span className="font-medium">{key}: </span>
                {value === null
                  ? "Not available — no provider billing API connected"
                  : String(value)}
              </p>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Request counts are observed locally; token pacing and costs are estimates. This is not
            your Google/Lovable remaining credit balance. Storage bytes cover MP3 metadata, not the
            retained legacy WAV cache.
          </p>
        </section>
      )}
    </section>
  );
}
