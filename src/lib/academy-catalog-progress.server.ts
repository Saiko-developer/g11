import { z } from "zod";
import { grade12Skills } from "@/data/grade12/syllabus";
import { audioCatalog, supplementalClip } from "./permanent-audio/catalog.server";
import { audioDb } from "./permanent-audio/store.server";
import type { AudioCatalogRow, AudioVersion } from "./permanent-audio/types";

export const catalogScope = z.object({
  version: z.literal(2),
  grade: z.union([z.literal(10), z.literal(11), z.literal(12)]).optional(),
  unit: z.number().int().min(1).max(12).optional(),
  section: z.enum(grade12Skills).optional(),
  clip: z.string().regex(/^[a-zA-Z0-9:_.-]{1,200}$/).optional(),
  audioDetails: z.literal(true).optional(),
  whiteboards: z.literal(true).optional(),
  layout: z.enum(["standard", "split"]).optional(),
}).strict().refine(({ layout, grade, unit, section }) =>
  !layout || (grade === 12 && unit === 1 && section === "reading"),
).refine(({audioDetails,grade,unit,section}) =>
  !audioDetails || (grade === 12 && !!unit && !!section),
);

type Scope = z.infer<typeof catalogScope>;
type CatalogRow = Pick<AudioCatalogRow, "id" | "grade" | "unit" | "section" | "script_hash" | "approved_version" | "authored_script" | "lesson_id" | "segment_id" | "segment_order" | "script_version">;
type VersionRow = Pick<AudioVersion, "id" | "clip_id" | "status" | "script_hash">;
type Counts = { registered: number; generated: number; approved: number; missing: number; pending: number };
const empty = (): Counts => ({ registered: 0, generated: 0, approved: 0, missing: 0, pending: 0 });
const PAGE_SIZE = 500;

async function readPages<T extends { id: string }>(
  read: (after?: string) => PromiseLike<{ data: unknown; error: unknown }>,
  signal: AbortSignal,
) {
  const rows = new Map<string,T>();
  let after: string | undefined;
  for (let page = 0; page < 40; page++) {
    signal.throwIfAborted();
    const {data,error} = await read(after);
    if (error || !Array.isArray(data)) throw Error("Academy catalog unavailable");
    const batch = data as T[];
    for (const row of batch) rows.set(row.id,row);
    if (batch.length < PAGE_SIZE) return [...rows.values()];
    after = batch.at(-1)?.id;
  }
  throw Error("Academy catalog exceeds the read limit");
}

export async function academyCatalogProgress(scope: Scope, signal: AbortSignal) {
  const db = audioDb();
  // Page both relations independently so a nested relationship limit cannot hide versions.
  const [catalog, versions, manifest] = await Promise.all([
    readPages<CatalogRow>(after => {
      let query = db.from("lesson_mp3_catalog")
        .select("id,grade,unit,section,script_hash,approved_version,authored_script,lesson_id,segment_id,segment_order,script_version")
        .not("removed_from_lesson", "is", true).order("id").limit(PAGE_SIZE);
      if (scope.grade) query = query.eq("grade", scope.grade);
      if (scope.unit) query = query.eq("unit", scope.unit);
      if (scope.section) query = query.eq("section", scope.section);
      if (scope.clip) query = query.eq("id", scope.clip);
      if (after) query = query.gt("id", after);
      return query.abortSignal(signal);
    },signal),
    readPages<VersionRow>(after => {
      let query = db.from("lesson_mp3_versions")
        .select("id,clip_id,status,script_hash,clip:lesson_mp3_catalog!lesson_mp3_versions_clip_id_fkey!inner(id)")
        .not("clip.removed_from_lesson", "is", true)
        .is("audio_deleted_at", null).not("storage_path", "is", null)
        .gt("bytes", 0).in("status", ["approved","pending","rejected"])
        .order("id").limit(PAGE_SIZE);
      if (scope.grade) query = query.eq("clip.grade", scope.grade);
      if (scope.unit) query = query.eq("clip.unit", scope.unit);
      if (scope.section) query = query.eq("clip.section", scope.section);
      if (scope.clip) query = query.eq("clip_id", scope.clip);
      if (after) query = query.gt("id", after);
      return query.abortSignal(signal);
    },signal),
    audioCatalog(),
  ]);
  const versionsByClip = new Map<string,VersionRow[]>();
  for (const version of versions) {
    const list=versionsByClip.get(version.clip_id) ?? [];
    list.push(version);
    versionsByClip.set(version.clip_id,list);
  }
  const totals = empty();
  const groups = new Map<string, Counts & { grade: number; unit: number; section: string }>();
  // Match Audio Manager: active registered rows need a bundled or supplemental clip.
  const authored = new Set(manifest.map(clip=>clip.id));
  for (const row of catalog) {
    if (!authored.has(row.id) && !supplementalClip(row).length) continue;
    const current = versionsByClip.get(row.id)?.filter(version => version.script_hash === row.script_hash) ?? [];
    const key = [row.grade, row.unit, row.section].join(":");
    const group = groups.get(key) ?? { grade: row.grade, unit: row.unit, section: row.section, ...empty() };
    for (const count of [totals, group]) {
      count.registered++;
      if (current.length) count.generated++;
      else count.missing++;
      if (current.some(v => v.id === row.approved_version && v.status === "approved")) count.approved++;
      if (current.some(v => v.status === "pending")) count.pending++;
    }
    groups.set(key, group);
  }
  return { totals, groups: [...groups.values()] };
}
