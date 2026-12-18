import { hasPreparedTeachingAudio, isGrade12ReadingSplitClip } from "@/lib/classroom/grade12-reading-split";
import { createHash, randomUUID } from "node:crypto";
import { forbiddenGrade12Speech } from "@/lib/classroom/grade12-narration";
import { requireUser } from "../api-guard.server";
import { classroomAdmin } from "../classroom/db.server";
import { publishedLesson } from "../classroom/manifest.server";
import { resolveClassroomLesson } from "../classroom/unit-course";
import { AUDIO_GRADES, audioCatalog, canEditAudioScript, supplementalClip, supplementalClips, usesTeachingScriptReview, type AudioClip } from "./catalog.server";
import { audioDb, deleteAudioVersion, rows, rpc, version, stored } from "./store.server";
import { VOX_CLOUD_DEFAULTS, VOX_CLOUD_MODEL, VOX_CLOUD_PROVIDER } from "./vox-cloud-settings";
import {
  saveVoxCloudProfile,
  uploadCloudReference,
  voxCloudConfigured,
  voxCloudEnabled,
  voxCloudProfile,
  voxCloudProfileSchema,
} from "./vox-cloud-profile.server";
import { workOneVoxCloudJob } from "./vox-cloud-worker.server";
import { importLessonMp3 } from "./import.server";
import { inspectMp3 } from "./codec.server";
import { clipDisplayPositions, type ClipDisplayPosition } from "./clip-order";
import { zipStream } from "./zip.server";
import { localAudioEnabled } from "./local-worker.server";
import { workOneAudioJob } from "./worker.server";
import {
  MAC_QUEUE_MIGRATION_MESSAGE,
  MAX_TEACHING_SCRIPT_CHARS,
  MAX_TEACHING_SPLIT_PARTS,
  MAX_LEGACY_NARRATION_CHARS,
  AudioDeletionUnavailableError,
  type AudioCatalogRow,
  type AudioVersion,
} from "./types";
import { z } from "zod";
export async function audioAdmin(request: Request) {
  const auth = await requireUser(request, { enforceAccountStatus: true });
  if (auth instanceof Response) return auth;
  if (!(await classroomAdmin(request)))
    return Response.json({ error: "Admins only" }, { status: 403 });
  return auth;
}
export function archiveParts<T extends { bytes: number }>(
  items: T[],
  maxBytes = 32 * 1024 * 1024,
  maxFiles = 20,
) {
  const parts: T[][] = [];
  let size = 0;
  for (const item of items) {
    if (item.bytes > maxBytes) throw Error("One audio asset exceeds archive size limit");
    if (!parts.length || parts.at(-1)!.length >= maxFiles || size + item.bytes > maxBytes) {
      parts.push([]);
      size = 0;
    }
    parts.at(-1)!.push(item);
    size += item.bytes;
  }
  return parts;
}
export function lessonArchiveParts<
  T extends {
    bytes: number;
    clip: { grade: number; unit: number; lesson_id: string; segment_order: number } & Partial<ClipDisplayPosition>;
  },
>(items: T[], grade: number, unit?: number) {
  const selected = items
    .filter(({ clip }) => clip.grade === grade && (unit === undefined || clip.unit === unit))
    .sort(
      (a, b) =>
        a.clip.unit - b.clip.unit ||
        (a.clip.displayLessonId ?? a.clip.lesson_id).localeCompare(
          b.clip.displayLessonId ?? b.clip.lesson_id, undefined, { numeric: true },
        ) ||
        (a.clip.displayOrder ?? a.clip.segment_order) - (b.clip.displayOrder ?? b.clip.segment_order),
    );
  if (unit !== undefined) return archiveParts(selected, undefined, 200);
  return Array.from({ length: 12 }, (_, i) => i + 1).flatMap((number) =>
    archiveParts(selected.filter(({ clip }) => clip.unit === number)),
  );
}
function filename(clip: AudioCatalogRow, versionId: string) {
  return `g${clip.grade}-unit${String(clip.unit).padStart(2, "0")}-${clip.section}-${clip.lesson_id}-segment${String(clip.segment_order).padStart(3, "0")}-${versionId.slice(0, 8)}.mp3`.replace(
    /[^a-zA-Z0-9_.-]/g,
    "-",
  );
}
const scriptSelection = z.object({
  grade: z.coerce.number().refine((grade) => grade === 10 || grade === 11 || grade === 12),
  unit: z.coerce.number().int().min(1).max(12),
  section: z.enum(["reading", "grammar", "writing", "vocabulary", "listening", "speaking"]),
});

function catalogEntry(clip: AudioClip) {
  const {
    id,
    grade,
    unit,
    lesson_id,
    section,
    segment_id,
    segment_order,
    script_hash,
    script_version,
  } = clip;
  return {
    id,
    grade,
    unit,
    lesson_id,
    section,
    segment_id,
    segment_order,
    script_hash,
    script_version,
  };
}

async function teachingScriptList(url: URL) {
  const parsed = scriptSelection.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) return Response.json({ error: "Invalid lesson selection" }, { status: 400 });
  const { grade, unit, section } = parsed.data;
  const { data, error } = await audioDb()
    .from("lesson_mp3_catalog")
    .select(
      "*,versions:lesson_mp3_versions!lesson_mp3_versions_clip_id_fkey(id,script_text,created_at)",
    )
    .eq("grade", grade)
    .eq("unit", unit)
    .eq("section", section)
    .not("versions.script_text", "is", null)
    .order("created_at", { referencedTable: "versions", ascending: false })
    .order("id", { referencedTable: "versions", ascending: false })
    .limit(1, { referencedTable: "versions" });
  if (error) throw Error("Could not load saved audio scripts");
  const rows = (data ?? []) as (AudioCatalogRow & {
    created_at?: string;
    versions?: { script_text: string }[];
  })[];
  const saved = new Map(rows.map((row) => [row.id, row]));
  const authored = (await audioCatalog())
    .filter((clip) => clip.grade === grade && clip.unit === unit && clip.section === section);
  const split = url.searchParams.get("layout") === "split" && grade === 12 && unit === 1 && section === "reading";
  const clips = split
    ? authored.filter(isGrade12ReadingSplitClip)
    : [...authored.filter((clip) => !isGrade12ReadingSplitClip(clip)), ...rows.flatMap(supplementalClip)];
  const positions = clipDisplayPositions(clips, new Map(rows.map((row) => [row.id, row.created_at])));
  const activePositions = clipDisplayPositions(
    clips.filter((clip) => !saved.get(clip.id)?.removed_from_lesson),
    new Map(rows.map((row) => [row.id, row.created_at])),
  );
  const byId = new Map(clips.map((clip) => [clip.id, clip]));

  return Response.json(
    {
      clips: [...positions].map(([id, position]) => {
        const clip = byId.get(id)!;
        const row = saved.get(id);
        return {
          id: clip.id,
          source: clip.source,
          lessonId: clip.lesson_id,
          parent: clip.source === "supplemental" ? clip.teachingTitle : undefined,
          ...(activePositions.get(id) ?? position),
          createdAt: row?.created_at,
          order: clip.segment_order,
          part: clip.part,
          draft: row?.script_draft != null,
          removed: row?.removed_from_lesson === true,
          editable: canEditAudioScript(clip),
          lessonTitle: clip.lessonTitle,
          text: row?.script_draft ?? row?.versions?.[0]?.script_text ?? clip.text,
        };
      }),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function audioManagerGet(request: Request) {
  const access = await audioAdmin(request);
  if (access instanceof Response) return access;
  try {
    const url = new URL(request.url),
      assetId = url.searchParams.get("version");
    if (url.searchParams.get("mp3") === "import")
      return await importLessonMp3(request, url.searchParams.get("clip"), access.userId);
    if (url.searchParams.get("scripts") === "1") return await teachingScriptList(url);
    if (assetId) {
      if (!z.string().uuid().safeParse(assetId).success)
        return Response.json({ error: "Invalid audio version" }, { status: 400 });
      const row = await version(assetId),
        download = url.searchParams.get("download") === "1";
      if (
        !row?.storage_path ||
        row.audio_deleted_at ||
        !["approved", "pending", "rejected"].includes(row.status) ||
        (download && row.status !== "approved")
      )
        return Response.json({ error: "Audio is not available for this action" }, { status: 404 });
      const bytes = await stored(row.storage_path);
      if (!bytes) return Response.json({ error: "Stored audio file is missing" }, { status: 404 });
      inspectMp3(bytes);
      const { data: clip, error } = await audioDb().from("lesson_mp3_catalog")
        .select("*").eq("id", row.clip_id).maybeSingle<AudioCatalogRow>();
      if (error || !clip) throw Error("Audio catalog entry missing");
      return new Response(bytes.slice().buffer as ArrayBuffer, {
        headers: {
          "Content-Type": "audio/mpeg",
          "Cache-Control": "private, no-store",
          ...(download
            ? { "Content-Disposition": `attachment; filename="${filename(clip, row.id)}"` }
            : {}),
        },
      });
    }
    const localEnabled = localAudioEnabled();
    if (localEnabled && url.searchParams.get("format") !== "zip")
      await rpc("lesson_mp3_local_expire");
    const [catalog, versions, manifest] = await Promise.all([
      rows<AudioCatalogRow>("lesson_mp3_catalog"),
      rows<AudioVersion>("lesson_mp3_versions"),
      audioCatalog(),
    ]);
    const versionsById = new Map(versions.map((version) => [version.id, version]));
    const current = new Map([...manifest, ...catalog.flatMap(supplementalClip)].map((c) => [c.id, c]));
    const positions = clipDisplayPositions([...current.values()], new Map(catalog.map((row) => [row.id, row.created_at])));
    const activeCatalog = catalog.filter((clip) => !clip.removed_from_lesson);
    const ready = activeCatalog.flatMap((clip) => {
      const v = clip.approved_version ? versionsById.get(clip.approved_version) : undefined;
      return v?.status === "approved" && !v.audio_deleted_at &&
        v.script_hash === clip.script_hash && v.storage_path
        ? [{ ...v, clip: { ...clip, ...positions.get(clip.id) } }] : [];
    });
    const grade = Number(url.searchParams.get("grade"));
    const rawUnit = url.searchParams.get("unit");
    const unit = rawUnit === null ? undefined : Number(rawUnit);
    if (url.searchParams.get("format") === "zip") {
      if (
        !AUDIO_GRADES.some((value) => value === grade) ||
        (unit !== undefined && (!Number.isInteger(unit) || unit < 1 || unit > 12))
      )
        return Response.json({ error: "Invalid archive selection" }, { status: 400 });
      const parts = lessonArchiveParts(ready, grade, unit);
      const part = Number(url.searchParams.get("part") ?? 0);
      if (!Number.isInteger(part) || !parts[part])
        return Response.json({ error: "No approved files in this archive part" }, { status: 404 });
      const selected = parts[part];
      const manifest = selected.map((v) => ({
        grade: v.clip.grade,
        unit: v.clip.unit,
        lesson: v.clip.lesson_id,
        section: v.clip.section,
        segmentOrder: v.clip.segment_order,
        filename: filename(v.clip, v.id),
        scriptVersion: v.script_version,
        scriptHash: v.script_hash,
        scriptText: v.script_text ?? null,
        voice: v.voice,
        ...(v.provider === "voxcpm2_local" ? { provider: v.provider, model: v.model } : {}),
        ...(v.provider === "manual_upload" ? { provider: v.provider } : {}),
        ...(v.provider === VOX_CLOUD_PROVIDER
          ? { provider: v.provider, model: VOX_CLOUD_MODEL }
          : {}),
        duration: v.duration,
        bytes: v.bytes,
        versionId: v.id,
      }));
      const stream = zipStream([
        {
          name: "manifest.json",
          read: async () =>
            new TextEncoder().encode(
              JSON.stringify(
                {
                  grade,
                  unit: selected[0].clip.unit,
                  scope: unit === undefined ? "grade" : "unit",
                  part: part + 1,
                  parts: parts.length,
                  clips: manifest,
                },
                null,
                2,
              ),
            ),
        },
        ...selected.map((v) => ({
          name: filename(v.clip, v.id),
          read: async () => {
            const bytes = await stored(v.storage_path!);
            if (!bytes) throw Error("Archive audio missing");
            inspectMp3(bytes);
            if (bytes.length !== v.bytes) throw Error("Stored MP3 size does not match metadata");
            return bytes;
          },
        })),
      ]);
      return new Response(stream, {
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": `attachment; filename="grade-${grade}${unit === undefined ? "-backup" : ""}-unit-${selected[0].clip.unit}-part-${part + 1}.zip"`,
          "Cache-Control": "private, no-store",
        },
      });
    }
    const [{ data: legacy }, { data: classroom }, { data: prepared }, controls, monitoring] = await Promise.all([
      audioDb().from("grade11_grammar_audio").select("hash,status"),
      audioDb().from("classroom_audio").select("hash,state"),
      audioDb().from("classroom_script_drafts").select("lesson_id,prepared_revision,revision,narration"),
      audioDb().from("lesson_mp3_control").select("*").eq("id", 1).single(),
      rpc<Record<string, unknown>>("lesson_mp3_stats"),
    ]);
    const preparedLessons = new Map((prepared ?? []).map((row) => [row.lesson_id, row]));
    const cached = new Set([
      ...(legacy ?? []).filter((r) => r.status === "ready").map((r) => `walkthrough-${r.hash}`),
      ...(classroom ?? []).filter((r) => r.state === "ready").map((r) => `classroom-${r.hash}`),
    ]);
    const cloudEnabled = voxCloudConfigured(controls.data?.vox_cloud_settings);
    const jobs = await rows<{
      version_id: string;
      state: string;
      engine?: string;
      progress?: number;
      attempts?: number;
      allow_generation?: boolean;
      lease_until?: string | null;
    }>(
      "lesson_mp3_jobs",
      localEnabled || cloudEnabled
        ? "version_id,state,engine,progress,attempts,allow_generation,lease_until"
        : "version_id,state",
    );
    const versionsByClip = new Map<string, AudioVersion[]>();
    for (const version of versions) {
      const group = versionsByClip.get(version.clip_id);
      if (group) group.push(version);
      else versionsByClip.set(version.clip_id, [version]);
    }
    const jobsByClip = new Map<string, typeof jobs>();
    for (const job of jobs) {
      const clipId = versionsById.get(job.version_id)?.clip_id;
      if (!clipId) continue;
      const group = jobsByClip.get(clipId);
      if (group) group.push(job);
      else jobsByClip.set(clipId, [job]);
    }
    const price = Number(process.env.AUDIO_MP3_ESTIMATED_USD_PER_MINUTE);
    monitoring.estimatedCostUsd =
      Number.isFinite(price) && price > 0
        ? (Number(monitoring.generatedSeconds ?? 0) / 60) * price
        : null;
    return Response.json(
      {
        clips: activeCatalog.flatMap((c) => {
          const authored = current.get(c.id);
          return authored
            ? [
                {
                  ...c,
                  ...positions.get(c.id),
                  script: authored.text,
                  pilot: authored.pilot,
                  source: authored.source,
                  lessonTitle: authored.lessonTitle,
                  part: authored.part,
                  editable: canEditAudioScript(authored),
                  ...(usesTeachingScriptReview(authored) && {
                    teachingAudioPrepared: hasPreparedTeachingAudio(authored, preparedLessons.get(authored.lesson_id)),
                  }),
                  legacyReady: cached.has(c.id),
                  versions: (versionsByClip.get(c.id) ?? [])
                    .sort((a, b) => b.created_at.localeCompare(a.created_at)),
                  jobs: jobsByClip.get(c.id) ?? [],
                },
              ]
            : [];
        }),
        localEnabled,
        voxCloudEnabled: cloudEnabled,
        voxCloudProfile: cloudEnabled
          ? voxCloudProfile(controls.data?.vox_cloud_settings ?? VOX_CLOUD_DEFAULTS)
          : undefined,
        audioDeletionAvailable:
          versions.length === 0 || Object.hasOwn(versions[0], "audio_deleted_at"),
        requiredInRepository: current.size - catalog.filter(
          (clip) => clip.removed_from_lesson && current.has(clip.id),
        ).length,
        stats: monitoring,
        control: {
          blocked_until: controls.data?.blocked_until ?? null,
          next_request_at: controls.data?.next_request_at ?? null,
        },
        ...(controls.data &&
          Object.hasOwn(controls.data, "local_grade") && {
            macQueueScope:
              controls.data.local_grade === null
                ? null
                : {
                    grade: controls.data.local_grade,
                    unit: controls.data.local_unit,
                  },
          }),
        unitArchiveParts: Object.fromEntries(
          AUDIO_GRADES.flatMap((g) =>
            Array.from({ length: 12 }, (_, i) => [
              `${g}-${i + 1}`,
              lessonArchiveParts(ready, g, i + 1).length,
            ]),
          ),
        ),
        archiveParts: Object.fromEntries(
          AUDIO_GRADES.map((g) => [g, lessonArchiveParts(ready, g).length]),
        ),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error(
      "[audio-manager]",
      error instanceof Error ? error.message : "library_unavailable",
    );
    return Response.json(
      {
        error:
          "Audio library is unavailable. Check the approved migration 0014 setup, database/storage connection and server logs. Do not reapply migrations blindly.",
      },
      { status: 503 },
    );
  }
}
const actionSchema = z.object({
  action: z.enum([
    "register",
    "enqueue",
    "regenerate",
    "approve",
    "reject",
    "resume",
    "retry",
    "work",
    "save-script",
    "queue-script",
    "process-selection",
    "save-vox-cloud-profile",
    "move-to-local",
    "move-queue",
    "dequeue",
    "set-mac-queue-scope",
    "add-script",
    "insert-script",
    "split-script",
    "remove-script",
    "restore-script",
    "delete-audio",
    "list-section-audio-deletion",
    "delete-section-audio",
  ]),
  lesson: scriptSelection.optional(),
  parent: z.object({ lessonId: z.string().min(1).max(120), segmentId: z.string().min(1).max(120) }).optional(),
  macQueueScope: z
    .object({
      grade: z.union([z.literal(10), z.literal(11), z.literal(12)]),
      unit: z.number().int().min(1).max(12),
    })
    .nullable()
    .optional(),
  ids: z.array(z.string().min(1).max(150)).max(1000).default([]),
  script: z.string().trim().min(1).max(MAX_TEACHING_SCRIPT_CHARS).optional(),
  side: z.enum(["before", "after"]).optional(),
  split: z.array(z.string().min(1).max(MAX_TEACHING_SCRIPT_CHARS))
    .min(2).max(MAX_TEACHING_SPLIT_PARTS).optional(),
  confirmed: z.boolean().default(false),
  engine: z.enum(["gemini", "voxcpm2", VOX_CLOUD_PROVIDER]).default("gemini"),
  voxCloudProfile: voxCloudProfileSchema.optional(),
});
async function generatedSectionVersions(scope: z.infer<typeof scriptSelection>, ids?: string[]) {
  const result: string[] = [];
  for (let offset = 0; ; offset += 500) {
    const query = audioDb().from("lesson_mp3_versions")
      .select("id,lesson_mp3_catalog!lesson_mp3_versions_clip_id_fkey!inner(grade,unit,section)")
      .eq("lesson_mp3_catalog.grade", scope.grade)
      .eq("lesson_mp3_catalog.unit", scope.unit)
      .eq("lesson_mp3_catalog.section", scope.section)
      .in("status", ["pending", "approved", "rejected"])
      .or("storage_path.not.is.null,raw_path.not.is.null");
    if (ids) query.in("id", ids);
    const { data, error } = await query.order("id").range(offset, offset + 499);
    if (error || !data) throw Error("Could not read generated audio for this section.");
    result.push(...data.map(({ id }) => String(id)));
    if (data.length < 500) return result;
  }
}
async function requireClassroomPublication(clip: AudioClip, requiresPublication = true) {
  if (usesTeachingScriptReview(clip)) {
    const { data, error } = await audioDb().from("classroom_script_drafts")
      .select("prepared_revision,revision,narration").eq("lesson_id", clip.lesson_id).maybeSingle();
    if (error || !hasPreparedTeachingAudio(clip, data))
      throw Error("Approve the script and choose Prepare Audio in Teaching Setup first.");
    return;
  }
  if (!requiresPublication) return;
  if (clip.source !== "classroom") return;
  const lesson = resolveClassroomLesson(clip.grade, clip.lesson_id);
  if (!lesson || !(await publishedLesson(lesson)))
    throw Error("Review and publish the classroom script in Teaching setup first");
}
// JARVIS uses the same prepared-script check and Vox cloud queue as Audio Manager.
export async function enqueueJarvisAudio(owner:string,scope:import("../jarvis-agents.server").AgentScope,selected:{id:string;hash:string}[]){
 if(!selected.length||selected.length>5||new Set(selected.map(x=>x.id)).size!==selected.length)throw Error("Authorize one to five distinct clips.");
 if(!(await voxCloudEnabled()))throw Error("VoxCPM2 Cloud API is disabled.");
 const {audioCandidates}=await import("../jarvis-agents.server");
 const current=await audioCandidates(scope,10000);
 const eligible=new Map(current.clips.map(x=>[x.id,x.hash]));
 const catalog=[...await audioCatalog(),...await supplementalClips(selected.map(x=>x.id))];
 const ready=selected.map(s=>catalog.find(c=>c.id===s.id&&c.script_hash===s.hash&&eligible.get(s.id)===s.hash));
 if(ready.some(c=>!c))throw Error("Audio selection changed. Request a fresh proposal.");
 for(const clip of new Map(ready.map(c=>[c!.lesson_id,c!])).values())await requireClassroomPublication(clip,false);
 const queued:string[]=[];
 for(const clip of ready){
  try{await rpc("lesson_mp3_vox_cloud_enqueue",{p_clip:clip!.id,p_user:owner,p_regenerate:false});queued.push(clip!.id);}
  catch{break;}
 }
 return {queued,requested:selected.length};
}
export async function audioManagerPost(request: Request) {
  const access = await audioAdmin(request);
  if (access instanceof Response) return access;
  const query = new URL(request.url).searchParams;
  if (query.get("mp3") === "import")
    return importLessonMp3(request, query.get("clip"), access.userId);
  if (query.get("vox-reference") === "1") {
    if (!(await voxCloudEnabled()))
      return Response.json({ error: "VoxCPM2 Cloud API is disabled." }, { status: 503 });
    try {
      return Response.json({ id: await uploadCloudReference(request) }, { status: 201 });
    } catch (error) {
      return Response.json(
        { error: error instanceof Error ? error.message : "Reference upload failed." },
        { status: 400 },
      );
    }
  }
  const mode = query.get("backup");
  if (mode === "check" || mode === "restore") {
    try {
      const { restoreAudio } = await import("./restore.server");
      return Response.json({
        report: await restoreAudio(request, access.userId, mode === "restore"),
      });
    } catch (error) {
      return Response.json(
        {
          error:
            error instanceof z.ZodError
              ? "Invalid backup manifest"
              : error instanceof Error
                ? error.message
                : "Backup import failed",
        },
        { status: 400 },
      );
    }
  }
  const raw = await request.text();
  if (raw.length > 160_000) return Response.json({ error: "Request too large" }, { status: 413 });
  const parsed = actionSchema.safeParse(
    (() => {
      try {
        return JSON.parse(raw);
      } catch {
        return null;
      }
    })(),
  );
  if (!parsed.success) {
    const tooLong = parsed.error.issues.some(
      (issue) => issue.code === "too_big" && issue.path[0] === "script",
    );
    return Response.json(
      {
        error: tooLong
          ? `Use ${MAX_TEACHING_SCRIPT_CHARS.toLocaleString("en-US")} characters or fewer for this clip.`
          : "Invalid audio action",
      },
      { status: 400 },
    );
  }
  const { action, ids, confirmed, engine } = parsed.data;
  if (ids.length > 200 && action !== "remove-script" && action !== "restore-script")
    return Response.json({ error: "Select at most 200 clips for this action." }, { status: 400 });
  const local = engine === "voxcpm2";
  const cloud = engine === VOX_CLOUD_PROVIDER;
  if ((cloud || action === "save-vox-cloud-profile") && !(await voxCloudEnabled()))
    return Response.json({ error: "VoxCPM2 Cloud API is disabled." }, { status: 503 });
  if (local && !localAudioEnabled())
    return Response.json({ error: "Local companion is not configured" }, { status: 503 });
  if (!confirmed && action !== "work" && action !== "list-section-audio-deletion")
    return Response.json({ error: "Please confirm this audio management action" }, { status: 400 });
  try {
    if (action === "work")
      return Response.json(cloud ? await workOneVoxCloudJob() : await workOneAudioJob());
    if (action === "save-vox-cloud-profile") {
      if (!parsed.data.voxCloudProfile || ids.length)
        throw Error("Enter valid VoxCPM2 Cloud settings.");
      await saveVoxCloudProfile(parsed.data.voxCloudProfile);
      return Response.json({ ok: true, message: "VoxCPM2 Cloud settings saved for new jobs." });
    }
    if (action === "set-mac-queue-scope") {
      const scope = parsed.data.macQueueScope;
      if (scope === undefined || ids.length)
        return Response.json(
          { error: "Select one grade and unit, or pause the Mac queue" },
          { status: 400 },
        );
      if (!localAudioEnabled())
        return Response.json({ error: "Local companion is not configured" }, { status: 503 });
      const { error } = await audioDb()
        .from("lesson_mp3_control")
        .update({ local_grade: scope?.grade ?? null, local_unit: scope?.unit ?? null })
        .eq("id", 1)
        .select("id")
        .single();
      if (error) {
        const message = ["42703", "PGRST204"].includes(error.code)
          ? MAC_QUEUE_MIGRATION_MESSAGE
          : "Could not update the Mac queue. Refresh before retrying.";
        return Response.json({ error: message }, { status: 503 });
      }
      return Response.json({
        ok: true,
        action,
        message: scope
          ? "Mac queue set to Grade " + scope.grade + " · Unit " + scope.unit + "."
          : "Mac queue paused after the current clip.",
      });
    }

    if (action === "list-section-audio-deletion" || action === "delete-section-audio") {
      const scope = parsed.data.lesson;
      if (!scope) return Response.json({ error: "Select one grade, unit and section." }, { status: 400 });
      if (action === "list-section-audio-deletion") {
        if (ids.length) return Response.json({ error: "Select a section only." }, { status: 400 });
        return Response.json({ ids: await generatedSectionVersions(scope) });
      }
      const selection = z.array(z.uuid()).min(1).max(8).safeParse(ids);
      if (!selection.success || new Set(ids).size !== ids.length)
        return Response.json({ error: "Select up to eight distinct audio versions per batch." }, { status: 400 });
      const targets = await generatedSectionVersions(scope, ids);
      if (targets.length !== ids.length || ids.some((id) => !targets.includes(id)))
        return Response.json({ error: "The section changed or the recordings are out of scope. Refresh before retrying." }, { status: 409 });

      let deleted = 0;
      const failures: { id: string; error: string }[] = [];
      for (const id of ids) {
        try {
          await deleteAudioVersion(id, access.userId);
          deleted++;
        } catch (error) {
          if (error instanceof AudioDeletionUnavailableError) throw error;
          failures.push({ id, error: error instanceof Error ? error.message : "Audio deletion failed." });
        }
      }
      return Response.json({ deleted, failures });
    }
    if (action === "delete-audio") {
      if (ids.length !== 1 || !z.string().uuid().safeParse(ids[0]).success)
        throw Error("Select one generated audio version");
      await deleteAudioVersion(ids[0], access.userId);
      return Response.json({
        ok: true,
        action,
        message: "Audio files permanently deleted. The saved script is available for regeneration.",
      });
    }
    if (action === "dequeue") {
      const scope = parsed.data.lesson;
      if (!scope || ids.length > 1)
        return Response.json({ error: "Choose one grade, unit and section." }, { status: 400 });
      const { data, error } = await audioDb().rpc("lesson_mp3_dequeue_section", {
        p_grade: scope.grade, p_unit: scope.unit, p_section: scope.section, p_clip: ids[0] ?? null,
      });
      if (error && ["PGRST202", "42883"].includes(error.code))
        return Response.json({ error: "Removing queued jobs requires migration 0046." }, { status: 503 });
      if (error || typeof data !== "number") throw Error("Could not remove queued jobs.");
      return Response.json({
        ok: true,
        removed: data,
        message: data
          ? `Removed ${data} queued job${data === 1 ? "" : "s"}.`
          : "No queued jobs were removed. Jobs that have started can finish before you edit their scripts.",
      });
    }
    if (action === "split-script") {
      const parts = parsed.data.split;
      if (ids.length !== 1 || !ids[0].startsWith("teaching-extra-") || !parts ||
          !parts.every((part) => part.trim()) || parts.join("").length > MAX_TEACHING_SCRIPT_CHARS)
        return Response.json({ error: "Choose a supplemental clip and mark split points with narration between them." }, { status: 400 });
      const multiple = parts.length > 2;
      const { data, error } = multiple
        ? await audioDb().rpc("lesson_mp3_split_teaching_clip_parts", { p_clip: ids[0], p_parts: parts })
        : await audioDb().rpc("lesson_mp3_split_teaching_clip", {
            p_clip: ids[0], p_first: parts[0], p_second: parts[1],
          });
      if (error && ["PGRST202", "42883"].includes(error.code))
        return Response.json({
          error: multiple ? "Splitting at multiple points requires migration 0044." : "Splitting clips requires migration 0042.",
        }, { status: 503 });
      if (error || typeof data !== "string")
        throw Error(error?.code === "PT409"
          ? error.message.includes("active audio job")
            ? "This clip has queued audio, generation in progress, or audio awaiting review. In Audio Manager, remove it from the queue if it has not started. For running or pending audio, finish generation or resolve the audio review first."
            : error.message
          : "Could not split this clip.");
      return Response.json({ ok: true, id: data });
    }
    if (action === "insert-script") {
      const { lesson, script, side } = parsed.data;
      if (!lesson || !script || !side || ids.length !== 1 || !ids[0].startsWith("teaching-extra-"))
        return Response.json({ error: "Choose an existing supplemental clip and enter narration." }, { status: 400 });
      if (lesson.grade === 12 && forbiddenGrade12Speech.test(script))
        return Response.json({ error: "Use plain spoken text without colons, quotation marks, brackets, slashes or hyphens." }, { status: 400 });
      const { data, error } = await audioDb().rpc("lesson_mp3_insert_teaching_clip", {
        p_grade: lesson.grade, p_unit: lesson.unit, p_section: lesson.section,
        p_anchor: ids[0], p_side: side, p_script: script,
      });
      if (error && ["PGRST202", "42883"].includes(error.code))
        return Response.json({ error: "Inserting clips requires migration 0057." }, { status: 503 });
      if (error?.code === "PT409")
        return Response.json({ error: error.message }, { status: 409 });
      if (error || typeof data !== "string") throw Error("Could not insert this clip.");
      return Response.json({ ok: true, action, id: data }, { status: 201 });
    }
    if (action === "add-script") {
      const { lesson, script, parent } = parsed.data;
      if (ids.length || !lesson || !script)
        throw Error("Choose a grade, unit and section and enter narration.");
      if (lesson.grade === 12 && forbiddenGrade12Speech.test(script))
        throw Error("Use plain spoken text without colons, quotation marks, brackets, slashes or hyphens.");
      if (parent) {
        const titleLesson = resolveClassroomLesson(lesson.grade, parent.lessonId);
        const position = titleLesson?.segments.findIndex(({ id }) => id === parent.segmentId) ?? -1;
        const matchingLesson = titleLesson?.unit === lesson.unit &&
          (titleLesson.section ?? "reading") === lesson.section;
        if (!matchingLesson || position < 0) throw Error("Choose a title from the selected lesson.");
        const id = `teaching-extra-${randomUUID()}`;
        const { error } = await audioDb().from("lesson_mp3_catalog").insert({
          id,
          grade: lesson.grade,
          unit: lesson.unit,
          section: lesson.section,
          lesson_id: `g${lesson.grade}-u${lesson.unit}-${lesson.section}-supplemental`,
          segment_id: `title:${parent.lessonId}:${parent.segmentId}`,
          segment_order: position + 1,
          script_hash: createHash("sha256").update(id).update(script).digest("hex"),
          script_version: "supplemental-v1",
          authored_script: script,
        });
        if (error) throw Error("Could not add this clip. Check that migration 0038 is applied.");
        return Response.json({ ok: true, action, id }, { status: 201 });
      }
      const id = await rpc<string>("lesson_mp3_add_teaching_clip", {
        p_grade: lesson.grade, p_unit: lesson.unit, p_section: lesson.section, p_script: script,
      });
      return Response.json({ ok: true, action, id }, { status: 201 });
    }
    const catalog = [...(await audioCatalog()), ...await supplementalClips(ids)];
    if (action === "register") {
      const clips = catalog.filter((clip) => !isGrade12ReadingSplitClip(clip));
      for (let offset = 0; offset < clips.length; offset += 200) {
        const batch = clips.slice(offset, offset + 200).map(catalogEntry);
        const { error } = await audioDb()
          .from("lesson_mp3_catalog")
          .upsert(batch, { onConflict: "id" });
        if (error) throw Error("Catalog registration failed");
      }
      return Response.json({ registered: clips.length });
    }
    if (!ids.length) throw Error("Select at least one clip or version");
    if (action === "move-queue") {
      const requested = [...new Set(ids)];
      const matching = requested.map((id) => catalog.find((clip) => clip.id === id));
      if (matching.some((clip) => !clip || (!cloud && !local && !clip.pilot)))
        throw Error("Select current clips eligible for the selected provider.");
      for (const clip of new Map(matching.map((clip) => [clip!.lesson_id, clip!])).values())
        await requireClassroomPublication(clip, !cloud && !local);
      let cloudSettings: unknown = null;
      if (cloud) {
        const { data, error } = await audioDb()
          .from("lesson_mp3_control")
          .select("vox_cloud_settings")
          .eq("id", 1)
          .single();
        if (error || !voxCloudConfigured(data?.vox_cloud_settings))
          throw Error("VoxCPM2 Cloud settings are unavailable.");
        cloudSettings = data!.vox_cloud_settings;
      }

      let moved = 0;
      for (let offset = 0; offset < requested.length; offset += 40) {
        const { data: clips, error: readError } = await audioDb()
          .from("lesson_mp3_catalog")
          .select("id")
          .in("id", requested.slice(offset, offset + 40))
          .eq("removed_from_lesson", false);
        if (readError) throw Error("Could not check the lesson catalog.");
        if (!clips?.length) continue;
        const clipIds = clips.map(({ id }) => id);
        // Some Gemini retries keep the version in Failed while their job is
        // queued. The Mac and Cloud workers require both rows to be queued.
        const { data: retries, error: retryError } = await audioDb()
          .from("lesson_mp3_jobs")
          .select("version_id,lesson_mp3_versions!inner(status)")
          .in("clip_id", clipIds)
          .neq("engine", engine)
          .eq("state", "queued")
          .eq("lesson_mp3_versions.status", "failed");
        if (retryError) throw Error("Could not check queued retries.");
        if (retries?.length) {
          const { error } = await audioDb()
            .from("lesson_mp3_versions")
            .update({ status: "queued", last_error: null })
            .in(
              "id",
              retries.map(({ version_id }) => version_id),
            )
            .eq("status", "failed");
          if (error) throw Error("Could not prepare the queued retry for the new provider.");
        }
        // The worker and this update lock the same job row. A previous lease
        // may remain on a queued retry; clear it and isolate the new assets.
        const { data: changed, error } = await audioDb()
          .from("lesson_mp3_jobs")
          .update({
            engine,
            ...(cloud ? { vox_cloud_settings: cloudSettings } : {}),
            state: "queued",
            token: null,
            lease_until: null,
            asset_token: crypto.randomUUID(),
            attempts: 0,
            progress: 0,
            allow_generation: true,
            regenerate: true,
            updated_at: new Date().toISOString(),
          })
          .in("clip_id", clipIds)
          .neq("engine", engine)
          .eq("state", "queued")
          .select("id");
        if (error) throw Error("Could not move queued clips. Refresh before retrying.");
        moved += changed?.length ?? 0;
      }
      const skipped = requested.length - moved;
      return Response.json({
        ok: true,
        action,
        moved,
        skipped,
        message:
          `Moved ${moved} queued clip(s) to the selected provider.` +
          (skipped ? ` ${skipped} were already assigned or no longer queued.` : ""),
      });
    }
    if (action === "move-to-local") {
      if (!local) throw Error("Select VoxCPM2 Local to move queued clips");
      if (ids.some((id) => !catalog.some((clip) => clip.id === id)))
        throw Error("Select clips from the current audio catalog");
      const requested = [...new Set(ids)];
      let moved = 0;
      for (let offset = 0; offset < requested.length; offset += 40) {
        const { data: clips, error: clipError } = await audioDb()
          .from("lesson_mp3_catalog")
          .select("id")
          .in("id", requested.slice(offset, offset + 40))
          .eq("removed_from_lesson", false);
        if (clipError) throw Error("Could not check the lesson catalog");
        if (!clips?.length) continue;
        // Conditional UPDATE and worker claims lock the same job row. A job the
        // Gemini worker has already claimed is never reassigned.
        const { data: changed, error } = await audioDb()
          .from("lesson_mp3_jobs")
          .update({ engine: "voxcpm2", progress: 0, updated_at: new Date().toISOString() })
          .in(
            "clip_id",
            clips.map(({ id }) => id),
          )
          .eq("engine", "gemini")
          .eq("state", "queued")
          .eq("attempts", 0)
          .eq("allow_generation", true)
          .is("token", null)
          .is("lease_until", null)
          .select("id");
        if (error) throw Error("Could not move queued clips. Refresh before retrying.");
        moved += changed?.length ?? 0;
      }
      const skipped = requested.length - moved;
      return Response.json({
        ok: true,
        action,
        message: moved
          ? "Moved " +
            moved +
            " to VoxCPM2. Start or leave the Mac companion running." +
            (skipped ? " " + skipped + " were no longer eligible." : "")
          : "No unstarted Gemini jobs were moved. Refresh the queue to see their current status.",
      });
    }
    if (action === "process-selection") {
      if (cloud) {
        if (ids.some((id) => !catalog.some((clip) => clip.id === id)))
          throw Error("Select current audio clips.");
        return Response.json(await workOneVoxCloudJob(ids));
      }
      if (ids.some((id) => !catalog.find((c) => c.id === id)?.pilot))
        throw Error("Select clips eligible for cloud generation");
      const result = await workOneAudioJob(ids);
      if (result.state === "idle") {
        const { data } = await audioDb()
          .from("lesson_mp3_control")
          .select("next_request_at,blocked_until")
          .eq("id", 1)
          .single();
        const blocked = Date.parse(data?.blocked_until ?? "") > Date.now();
        const wait = Date.parse(data?.next_request_at ?? "") - Date.now();
        return Response.json({
          ...result,
          retryInMs: !blocked && wait > 0 && wait <= 60000 ? wait + 250 : null,
        });
      }
      return Response.json(result);
    }
    if (action === "remove-script" || action === "restore-script") {
      const scope = parsed.data.lesson;
      const requested = [...new Set(ids)];
      const byId = new Map(catalog.map((clip) => [clip.id, clip]));
      const clips = requested.map((id) => byId.get(id));
      if (clips.some((clip) => !clip || (scope && (
        clip.grade !== scope.grade || clip.unit !== scope.unit || clip.section !== scope.section
      )))) throw Error("Choose clips from the selected lesson.");
      const register = await audioDb().from("lesson_mp3_catalog")
        .upsert(clips.map((clip) => catalogEntry(clip!)), { onConflict: "id", ignoreDuplicates: true });
      if (register.error) throw Error("Could not register the selected clips.");
      const removed = action === "remove-script";
      const updated: string[] = [];
      const cleanupFailed: string[] = [];
      for (let offset = 0; offset < requested.length; offset += 40) {
        const batch = requested.slice(offset, offset + 40);
        const change = audioDb().from("lesson_mp3_catalog").update(removed
          ? { removed_from_lesson: true, approved_version: null }
          : { removed_from_lesson: false });
        const { data, error } = await change.in("id", batch).select("id");
        const matched = new Set((data ?? []).map((row) => row.id));
        if (!error && removed) {
          for (const id of batch.filter(id => matched.has(id))) {
            try {
              const db = audioDb();
              // Prevent all three worker types from completing a removed clip.
              const jobs = await db.from("lesson_mp3_jobs").update({
                state: "interrupted", token: null, lease_until: null, allow_generation: false,
                updated_at: new Date().toISOString(),
              }).eq("clip_id", id).in("state", ["queued", "running", "failed", "interrupted"]);
              if (jobs.error) throw Error("Queue cancellation failed.");
              const rejected = await db.from("lesson_mp3_versions").update({
                status: "rejected", updated_at: new Date().toISOString(),
              }).eq("clip_id", id).in("status", ["queued", "generating", "failed", "pending", "approved"]);
              if (rejected.error) throw Error("Audio unpublication failed.");
              const clip = byId.get(id)!;
              if (clip.grade === 12) {
                const board = await db.from("grade12_classroom_board_support").delete().eq("clip_id", id);
                if (board.error) throw Error("Whiteboard cleanup failed.");
              }
              const assets = await db.from("lesson_mp3_versions").select("id,storage_path,raw_path")
                .eq("clip_id", id).or("storage_path.not.is.null,raw_path.not.is.null");
              if (assets.error) throw Error("Audio lookup failed.");
              for (const asset of assets.data ?? []) await deleteAudioVersion(asset.id, access.userId);
            } catch {
              cleanupFailed.push(id);
            }
          }
        }
        updated.push(...batch.filter((id) => matched.has(id) && !cleanupFailed.includes(id)));
        if (error || batch.some((id) => !matched.has(id))) return Response.json({
          error: "Could not update all selected clips. Review your remaining selection and retry.",
          updated,
        }, { status: 503 });
      }
      if (cleanupFailed.length) return Response.json({ error: "Clips hidden; cleanup incomplete for some clips. Retry removal from Teacher Setup.", updated, cleanupFailed }, { status: 503 });
      return Response.json({ ok: true, action, updated });
    }
    if (action === "save-script" || action === "queue-script") {
      const [id] = ids;
      const script = parsed.data.script;
      const clip = catalog.find((c) => c.id === id);
      if (ids.length !== 1 || !clip || !canEditAudioScript(clip) || !script)
        throw Error("Select one editable clip and enter a script");
      if (clip.grade === 12 && clip.source === "classroom" && forbiddenGrade12Speech.test(script))
        throw Error(
          "Use plain spoken text without colons, quotation marks, brackets, slashes or hyphens.",
        );
      if (action === "queue-script" && !cloud && script.length > MAX_LEGACY_NARRATION_CHARS)
        throw Error("Select VoxCPM2 Cloud to generate scripts over 3,500 characters.");
      if (action === "save-script") {
        const { error: registrationError } = await audioDb()
          .from("lesson_mp3_catalog")
          .upsert(catalogEntry(clip), { onConflict: "id", ignoreDuplicates: true });
        if (registrationError) throw Error("Audio catalog entry could not be registered");
        const { error } = await audioDb()
          .from("lesson_mp3_catalog")
          .update({ script_draft: script })
          .eq("id", id)
          .select("id")
          .single();
        if (error) throw Error("Draft could not be saved. Check migration 0032.");
      } else if (cloud) {
        await rpc("lesson_mp3_vox_cloud_enqueue", {
          p_clip: id,
          p_user: access.userId,
          p_regenerate: true,
        });
      } else {
        if (!local) await requireClassroomPublication(clip);
        await rpc(local ? "lesson_mp3_local_enqueue" : "lesson_mp3_enqueue_draft", {
          p_clip: id,
          p_user: access.userId,
          p_script: script,
          ...(local ? { p_regenerate: true } : {}),
        });
      }
      return Response.json({ ok: true, action });
    }
    if (action === "approve" && ids.length > 1) {
      const versions = [...new Set(ids)].sort();
      if (versions.some((id) => !z.string().uuid().safeParse(id).success))
        throw Error("Invalid audio version");
      for (let offset = 0; offset < versions.length; offset += 6) {
        await Promise.all(
          versions.slice(offset, offset + 6).map(async (id) => {
            const row = await version(id);
            if (row?.status !== "pending" || !row.storage_path)
              throw Error("Only pending versions can be approved in a batch");
            const bytes = await stored(row.storage_path);
            if (!bytes || inspectMp3(bytes).bytes !== row.bytes)
              throw Error("MP3 file missing or invalid");
          }),
        );
      }
      await rpc("lesson_mp3_approve_selection", { p_versions: versions, p_user: access.userId });
      return Response.json({ ok: true, action, message: `Approved ${versions.length} clips` });
    }
    if (action === "enqueue" || action === "regenerate") {
      const selected = catalog.filter((clip) => ids.includes(clip.id));
      for (const clip of new Map(selected.map((clip) => [clip.lesson_id, clip])).values())
        await requireClassroomPublication(clip, !cloud && !local);
    }
    const withSavedScripts = new Set<string>();
    if (action === "enqueue" && !cloud) {
      // Keep the query URL within PostgREST proxy limits for large selections.
      for (let offset = 0; offset < ids.length; offset += 40) {
        const batch = ids.slice(offset, offset + 40);
        const [drafts, deleted] = await Promise.all([
          audioDb()
            .from("lesson_mp3_catalog")
            .select("id")
            .in("id", batch)
            .not("script_draft", "is", null),
          audioDb()
            .from("lesson_mp3_versions")
            .select(
              "clip_id,lesson_mp3_catalog!lesson_mp3_versions_clip_id_fkey!inner(approved_version)",
            )
            .in("clip_id", batch)
            .not("audio_deleted_at", "is", null)
            .is("lesson_mp3_catalog.approved_version", null),
        ]);
        // Projects that predate the deletion migration have no deleted scripts to recover.
        if (drafts.error || (deleted.error && deleted.error.code !== "42703"))
          throw Error("Could not check for updated scripts before generation");
        for (const row of drafts.data ?? []) withSavedScripts.add(row.id);
        for (const row of deleted.data ?? []) withSavedScripts.add(row.clip_id);
      }
    }
    for (const id of ids) {
      if (action === "enqueue" || action === "regenerate") {
        const clip = catalog.find((c) => c.id === id);
        if (!clip || (!local && !cloud && !clip.pilot))
          throw Error("This clip is unavailable for the selected provider");
        if (cloud) {
          await rpc("lesson_mp3_vox_cloud_enqueue", {
            p_clip: id,
            p_user: access.userId,
            p_regenerate: action === "regenerate",
          });
          continue;
        }
        if (action === "regenerate" || withSavedScripts.has(id)) {
          await rpc("lesson_mp3_regenerate", {
            p_clip: id,
            p_user: access.userId,
            p_engine: engine,
          });
        } else {
          await rpc(local ? "lesson_mp3_local_enqueue" : "lesson_mp3_enqueue", {
            p_clip: id,
            p_user: access.userId,
            p_regenerate: false,
          });
        }
      } else {
        if (!z.string().uuid().safeParse(id).success) throw Error("Invalid audio version");
        const row = await version(id);
        if (!row || row.audio_deleted_at) throw Error("Audio version is unavailable");
        if (action === "approve" || action === "reject") {
          if (action === "approve") {
            if (!row.storage_path) throw Error("MP3 is not ready");
            const data = await stored(row.storage_path);
            if (!data) throw Error("MP3 file missing");
            const info = inspectMp3(data);
            if (info.bytes !== row.bytes) throw Error("MP3 size mismatch");
          }
          await rpc("lesson_mp3_review", {
            p_version: id,
            p_user: access.userId,
            p_action: action,
          });
        } else {
          if (row.status === "rejected") throw Error("Enqueue the current script to create a new job.");
          const clip = catalog.find((c) => c.id === row.clip_id);
          let assignedEngine: string | undefined;
          if (
            localAudioEnabled() ||
            row.provider === VOX_CLOUD_PROVIDER ||
            (await voxCloudEnabled())
          ) {
            const { data: job, error } = await audioDb()
              .from("lesson_mp3_jobs")
              .select("engine")
              .eq("version_id", id)
              .maybeSingle();
            if (error) throw Error("Could not identify the audio job's provider");
            assignedEngine = job?.engine;
          }
          if ((assignedEngine ?? row.provider) === VOX_CLOUD_PROVIDER) {
            if (!(await voxCloudEnabled())) throw Error("VoxCPM2 Cloud API is disabled.");
            if (action === "resume") {
              const { data, error } = await audioDb()
                .from("lesson_mp3_catalog")
                .select("script_draft")
                .eq("id", row.clip_id)
                .single();
              if (error) throw Error("Could not check the current script draft.");
              if (data.script_draft && data.script_draft !== row.script_text)
                throw Error("The saved draft has changed. Use Retry to generate the latest draft.");
            }
            // An empty selection reaps expired leases without claiming any queued job.
            if (row.status === "generating")
              await rpc("lesson_mp3_vox_cloud_claim", { p_clips: [] });
            if (
              !(await rpc<boolean>("lesson_mp3_vox_cloud_requeue", {
                p_version: id,
                p_generate: action === "retry",
              }))
            )
              throw Error(
                "Only failed or interrupted VoxCPM2 Cloud jobs without another active version can be resumed.",
              );
            continue;
          }
          const localVersion = assignedEngine
            ? assignedEngine === "voxcpm2"
            : row.provider === "voxcpm2_local";
          if (localVersion) {
            if (!localAudioEnabled()) throw Error("Local companion is not configured");
            if (!clip) throw Error("Fixed script is unavailable");
            if (
              !(await rpc<boolean>("lesson_mp3_local_requeue", {
                p_version: id,
                p_generate: action === "retry",
              }))
            )
              throw Error(
                "Only failed or interrupted local jobs without another active version can be resumed",
              );
            continue;
          }
          if (!clip?.pilot) throw Error("Version is outside the cloud audio library");
          const { data: job, error } = await audioDb()
            .from("lesson_mp3_jobs")
            .update({
              state: "queued",
              allow_generation: action === "retry",
              updated_at: new Date().toISOString(),
            })
            .eq("version_id", id)
            .in("state", ["failed", "interrupted"])
            .select("id");
          if (error || !job?.length) throw Error("Only failed or interrupted jobs can be resumed");
        }
      }
    }
    return Response.json({
      ok: true,
      action,
      ...(local && (action === "enqueue" || action === "regenerate")
        ? { message: "Queue updated. Start the Mac companion to process Local clips." }
        : {}),
    });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Audio action failed" },
      { status: error instanceof AudioDeletionUnavailableError ? 503 : 409 },
    );
  }
}
