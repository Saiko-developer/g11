import { z } from "zod";
import { audioDb, stored } from "@/lib/permanent-audio/store.server";
import { clipDisplayPositions } from "@/lib/permanent-audio/clip-order";
import { supplementalClip } from "@/lib/permanent-audio/catalog.server";
import type { AudioCatalogRow, AudioVersion } from "@/lib/permanent-audio/types";
import { grade12Skills } from "@/data/grade12/syllabus";

const input = z
  .object({
    grade: z.literal("12"),
    unit: z.coerce.number().int().min(2).max(12),
    skill: z.enum(grade12Skills),
    clip: z.string().max(150).optional(),
    version: z.uuid().optional(),
  })
  .refine(({ clip, version }) => Boolean(clip) === Boolean(version));

const headers = { "Cache-Control": "private, no-store" };
const unavailable = () =>
  Response.json({ error: "classroom_audio_unavailable" }, { status: 503, headers });
const missing = () => Response.json({ error: "clip_not_available" }, { status: 404, headers });

type ApprovedVersion = Pick<
  AudioVersion,
  "id" | "clip_id" | "script_hash" | "script_text" | "status" | "storage_path" | "audio_deleted_at"
>;
type CatalogEntry = AudioCatalogRow & { approved: ApprovedVersion | ApprovedVersion[] | null };

/** Called after the classroom endpoint validates the signed-in account. */
export async function grade12TeacherClips(params: URLSearchParams) {
  const parsed = input.safeParse(Object.fromEntries(params));
  if (!parsed.success) return missing();
  const { unit, skill, clip, version } = parsed.data;
  try {
    let query = audioDb()
      .from("lesson_mp3_catalog")
      .select(
        "id,grade,unit,section,lesson_id,segment_id,segment_order,script_hash,script_version,authored_script,approved_version,removed_from_lesson,created_at,approved:lesson_mp3_versions!lesson_mp3_approved_fk(id,clip_id,script_hash,script_text,status,storage_path,audio_deleted_at)",
      )
      .eq("grade", 12)
      .eq("unit", unit)
      .eq("section", skill)
      .eq("lesson_id", `g12-u${unit}-${skill}-supplemental`)
      .eq("removed_from_lesson", false)
      .not("approved_version", "is", null);
    if (clip) query = query.eq("id", clip);
    const { data, error } = await query.order("segment_order").order("created_at").order("id");
    if (error) return unavailable();
    const rows = ((data ?? []) as CatalogEntry[]).map(({ approved, ...row }) => ({
      ...row,
      approved: Array.isArray(approved)
        ? approved.find(({ id }) => id === row.approved_version)
        : approved,
    }));
    const eligible = rows.filter(
      ({ approved, ...row }) =>
        !row.removed_from_lesson &&
        approved?.id === row.approved_version &&
        approved?.clip_id === row.id &&
        approved?.script_hash === row.script_hash &&
        approved?.status === "approved" &&
        Boolean(approved.storage_path) &&
        !approved.audio_deleted_at,
    );
    const byId = new Map(eligible.map((row) => [row.id, row]));
    const positions = clipDisplayPositions(
      eligible.flatMap(supplementalClip),
      new Map(eligible.map((row) => [row.id, row.created_at])),
    );
    if (clip) {
      const entry = byId.get(clip);
      if (!positions.has(clip) || !entry?.approved?.storage_path || entry.approved.id !== version)
        return missing();
      const bytes = await stored(entry.approved.storage_path);
      if (!bytes?.byteLength) return unavailable();
      return new Response(new Uint8Array(bytes).buffer, {
        headers: { ...headers, "Content-Type": "audio/mpeg" },
      });
    }
    return Response.json(
      {
        clips: [...positions.keys()].map((id) => {
          const row = byId.get(id)!;
          return {
            id,
            version: row.approved!.id,
            text: row.approved!.script_text ?? row.authored_script,
          };
        }),
      },
      { headers },
    );
  } catch {
    return unavailable();
  }
}
