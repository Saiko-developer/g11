import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const { PGlite } = createRequire(resolve(process.argv[2] || "package.json"))(
  "@electric-sql/pglite",
);
const db = new PGlite();
const uid = "00000000-0000-4000-8000-000000000001";
const rev = "00000000-0000-4000-8000-000000000002";
const newer = "00000000-0000-4000-8000-000000000003";
const lesson = "g12-u1-writing";
const old = "00000000-0000-4000-8000-000000000004";
const same = "00000000-0000-4000-8000-000000000005";
const replacement = "00000000-0000-4000-8000-000000000006";
const clips = JSON.stringify([
  { id: "clip1", original: "Original one." },
  { id: "clip2", original: "Original two." },
]);
await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE TABLE public.classroom_publications (
 lesson_id text, version text, content_hash text, narration jsonb, reviewed_by uuid, reviewed_at timestamptz, PRIMARY KEY(lesson_id,version)
);
CREATE TABLE public.lesson_mp3_catalog (
 id text PRIMARY KEY, lesson_id text, grade int, unit int, segment_order int, removed_from_lesson boolean DEFAULT false,
 approved_version uuid, script_hash text, script_draft text, section text, segment_id text, script_version text
);
CREATE TABLE public.lesson_mp3_versions (
 id uuid PRIMARY KEY, clip_id text NOT NULL, script_hash text, script_text text, status text,
 storage_path text, audio_deleted_at timestamptz, bytes bigint, duration float, last_error text, updated_at timestamptz
);
CREATE TABLE lesson_mp3_control (id int PRIMARY KEY, lease_until timestamptz, blocked_until timestamptz, next_request_at timestamptz);
CREATE TABLE lesson_mp3_jobs (
 id int PRIMARY KEY, version_id uuid, clip_id text, engine text, state text,
 lease_until timestamptz, updated_at timestamptz, created_at timestamptz DEFAULT now(), attempts int DEFAULT 0, token uuid
);
INSERT INTO lesson_mp3_control(id) VALUES(1);
GRANT ALL ON public.classroom_publications,public.lesson_mp3_catalog,public.lesson_mp3_versions,public.lesson_mp3_control,public.lesson_mp3_jobs TO service_role;
`);
try {
  await db.exec(await readFile("drizzle/migrations/0036_teaching_script_review.sql", "utf8"));
  await db.exec("SET ROLE authenticated");
  await assert.rejects(
    db.exec("SELECT * FROM public.classroom_script_drafts"),
    /permission denied/,
  );
  await assert.rejects(
    db.query("SELECT public.classroom_teaching_audio($1,$2,'test','hash',$3,false)", [
      lesson,
      rev,
      clips,
    ]),
    /permission denied/,
  );
  await db.exec("SET ROLE service_role");
  await db.query(
    "INSERT INTO lesson_mp3_catalog(id,lesson_id,grade,unit,segment_order,approved_version,script_hash) VALUES ('clip1',$1,12,1,1,$2,'a'),('clip2',$1,12,1,2,$3,'b')",
    [lesson, old, same],
  );
  await db.query(
    "INSERT INTO lesson_mp3_versions(id,clip_id,script_hash,script_text,status,storage_path,audio_deleted_at,bytes,duration) VALUES ($1,'clip1','a',NULL,'approved','one.mp3',NULL,20,1.0),($2,'clip2','b',NULL,'approved','two.mp3',NULL,20,1.0)",
    [old, same],
  );
  await db.query(
    'INSERT INTO classroom_script_drafts(lesson_id,revision,narration,saved_by) VALUES($1,$2,\'["Replacement one.","Original two."]\',$3)',
    [lesson, rev, uid],
  );
  const operate = async (publish, revision = rev) =>
    (
      await db.query(
        "SELECT public.classroom_teaching_audio($1,$2,'test','hash',$3,$4) AS result",
        [lesson, revision, clips, publish],
      )
    ).rows[0].result;
  assert.deepEqual(await operate(false), { reason: "review_required" });
  await db.query(
    "UPDATE classroom_script_drafts SET reviewed_by=$1,reviewed_at=now(),reviewed_revision=revision,reviewed_narration=narration",
    [uid],
  );
  assert.deepEqual(await operate(true), { reason: "prepare_required" });
  assert.deepEqual(await operate(false), { ok: true });
  assert.deepEqual(
    (await db.query("SELECT approved_version,script_draft FROM lesson_mp3_catalog ORDER BY id"))
      .rows,
    [
      { approved_version: old, script_draft: "Replacement one." },
      { approved_version: same, script_draft: null },
    ],
  );
  assert.deepEqual(await operate(true), { reason: "audio_required", missing: 1 });
  assert.equal((await db.query("SELECT * FROM classroom_publications")).rows.length, 0);
  await db.query(
    "INSERT INTO lesson_mp3_versions(id,clip_id,script_hash,script_text,status,storage_path,audio_deleted_at,bytes,duration) VALUES ($1,'clip1','a','Replacement one.','pending','replacement.mp3',NULL,30,2.0)",
    [replacement],
  );
  await db.query("UPDATE lesson_mp3_catalog SET script_draft=NULL WHERE id='clip1'");
  assert.deepEqual(await operate(true), { reason: "audio_required", missing: 1 });
  await db.query("UPDATE lesson_mp3_versions SET status='approved' WHERE id=$1", [replacement]);
  await db.query("UPDATE lesson_mp3_catalog SET approved_version=$1 WHERE id='clip1'", [
    replacement,
  ]);
  assert.deepEqual(await operate(true), { ok: true });
  assert.deepEqual(
    (await db.query("SELECT audio_versions,narration FROM classroom_publications")).rows[0],
    { audio_versions: [replacement, same], narration: ["Replacement one.", "Original two."] },
  );
  await db.query(
    'UPDATE classroom_script_drafts SET revision=$1,narration=\'["New draft.","Original two."]\'',
    [newer],
  );
  assert.deepEqual(
    (await db.query("SELECT reviewed_narration FROM classroom_script_drafts")).rows[0]
      .reviewed_narration,
    ["Replacement one.", "Original two."],
  );
  assert.deepEqual(await operate(false, newer), { reason: "review_required" });
  assert.deepEqual(await operate(true), { reason: "review_required" });
  assert.deepEqual(
    (await db.query("SELECT audio_versions FROM classroom_publications")).rows[0].audio_versions,
    [replacement, same],
  );
  console.log(
    "0036 SQL passed: server-only access, review gate, atomic handoff, unchanged audio reuse, approval gate, pinned playback and stale revision protection.",
  );
  await db.exec("RESET ROLE");
  await db.exec(await readFile("drizzle/migrations/0038_teaching_clip_controls.sql", "utf8"));
  await db.exec("SET ROLE authenticated");
  await assert.rejects(
    db.exec("SELECT public.lesson_mp3_add_teaching_clip(12,12,'listening','Extra.')"),
    /permission denied/,
  );
  await db.exec("SET ROLE service_role");
  await assert.rejects(
    db.exec("SELECT public.lesson_mp3_add_teaching_clip(12,13,'listening','Extra.')"),
    /Invalid grade/,
  );
  const add = () => db.exec("SELECT public.lesson_mp3_add_teaching_clip(12,12,'listening','Extra.')");
  await add();
  await add();
  const extras = (await db.query(
    "SELECT id,segment_order,authored_script,approved_version FROM lesson_mp3_catalog WHERE lesson_id='g12-u12-listening-supplemental' ORDER BY segment_order",
  )).rows;
  assert.deepEqual(extras.map(({ segment_order, authored_script, approved_version }) =>
    [segment_order, authored_script, approved_version]), [[1, "Extra.", null], [2, "Extra.", null]]);
  assert.notEqual(extras[0].id, extras[1].id);
  await db.query(
    "UPDATE classroom_script_drafts SET revision=$1,narration=reviewed_narration",
    [rev],
  );
  await db.exec("UPDATE lesson_mp3_catalog SET removed_from_lesson=true WHERE id='clip1'");
  assert.deepEqual(await operate(false), { ok: true });
  assert.deepEqual(await operate(true), { ok: true });
  assert.deepEqual(
    (await db.query("SELECT to_jsonb(audio_versions) AS versions FROM classroom_publications")).rows[0].versions,
    [null, same],
  );
  assert.equal(
    (await db.query("SELECT approved_version FROM lesson_mp3_catalog WHERE id='clip1'")).rows[0].approved_version,
    replacement,
  );
  await db.query(
    "INSERT INTO lesson_mp3_jobs(id,version_id,clip_id,engine,state) VALUES (1,$1,'clip1','gemini','queued')",
    [replacement],
  );
  assert.deepEqual((await db.query("SELECT id FROM public.lesson_mp3_claim_cloud(NULL)")).rows, []);
  assert.equal((await db.query("SELECT state FROM lesson_mp3_jobs WHERE id=1")).rows[0].state, "queued");
  await db.exec("UPDATE lesson_mp3_catalog SET removed_from_lesson=false WHERE id='clip1'");
  assert.deepEqual(await operate(true), { ok: true });
  assert.deepEqual(
    (await db.query("SELECT audio_versions FROM classroom_publications")).rows[0].audio_versions,
    [replacement, same],
  );
  console.log("0038 SQL passed: service-only creation, section validation, clip order, and audio-preserving removal and restore.");

} finally {
  await db.close();
}
