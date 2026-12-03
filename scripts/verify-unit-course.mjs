import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const { PGlite } = createRequire(resolve(process.argv[2]))("@electric-sql/pglite");
const db = new PGlite();
const alice = "00000000-0000-4000-8000-000000000001";
const bob = "00000000-0000-4000-8000-000000000002";
try {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
 CREATE SCHEMA auth; CREATE SCHEMA storage;
 CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 CREATE TABLE profiles(id uuid PRIMARY KEY,status text DEFAULT 'active',suspended_until timestamptz);
 CREATE TABLE tutor_wallets(user_id uuid PRIMARY KEY,bonus_left int DEFAULT 0,updated_at timestamptz DEFAULT now());
 CREATE TABLE tutor_usage(user_id uuid,day date,used int,PRIMARY KEY(user_id,day));
 CREATE FUNCTION mm_today() RETURNS date LANGUAGE sql STABLE AS $$SELECT (now() AT TIME ZONE 'Asia/Yangon')::date$$;
 CREATE FUNCTION is_active_ai_account() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND status='active')$$;
 CREATE FUNCTION tutor_quota() RETURNS jsonb LANGUAGE plpgsql SET search_path=public AS $$DECLARE n int; BEGIN
 INSERT INTO tutor_wallets(user_id) VALUES(auth.uid()) ON CONFLICT DO NOTHING;
 SELECT COALESCE((SELECT used FROM tutor_usage WHERE user_id=auth.uid() AND day=mm_today()),0) INTO n;
 RETURN jsonb_build_object('daily_left',greatest(2-n,0),'unlimited',false); END$$;`);
  for (const file of [
    "0002_reading_classroom_progress",
    "0003_teacher_led_daily_plan",
    "0009_unit_teaching_and_homework",
    "0010_classroom_grammar_writing_methods",
    "0012_writing_teacher_style",
  ])
    await db.exec(await readFile(`drizzle/migrations/${file}.sql`, "utf8"));
  await db.exec("GRANT USAGE ON SCHEMA auth TO authenticated,anon,service_role");
  await db.query("INSERT INTO auth.users VALUES($1),($2)", [alice, bob]);
  await db.query("INSERT INTO profiles(id) VALUES($1),($2)", [alice, bob]);
  const finish = async (skill, practised = true, user = alice) =>
    (
      await db.query(
        "SELECT save_unit_section($1,$2,$3,repeat('a',64),'{\"draft\":\"practice\"}',$4,true) AS r",
        [
          user,
          skill,
          skill === "reading"
            ? "teacher-v2"
            : skill === "grammar"
              ? "rule-first-v1"
              : skill === "writing"
                ? "point-first-v2"
                : "unit-teacher-v1",
          practised,
        ],
      )
    ).rows[0].r;
  const skills = ["reading", "vocabulary", "grammar", "listening", "speaking", "writing"];
  const counts = [64, 12, 16, 8, 12, 16];
  const save = async (skill, count) =>
    db.query("SELECT save_classroom_progress($1,$2,$3,0,0,$4,0,$5)", [
      alice,
      `g10-u1-${skill}`,
      skill === "reading"
        ? "teacher-v2"
        : skill === "grammar"
          ? "rule-first-v1"
          : skill === "writing"
            ? "point-first-v2"
            : "unit-teacher-v1",
      Array.from({ length: count }, (_, i) => i),
      count,
    ]);
  await db.exec("SET ROLE service_role");
  assert.equal((await finish("reading")).reason, "teacher_review_required");
  await db.query(
    "INSERT INTO classroom_publications(lesson_id,version,content_hash,reviewed_by) SELECT 'g10-u1-'||s,CASE s WHEN 'reading' THEN 'teacher-v2' WHEN 'grammar' THEN 'rule-first-v1' WHEN 'writing' THEN 'point-first-v2' ELSE 'unit-teacher-v1' END,repeat('a',64),$1 FROM unnest($2::text[]) s",
    [alice, skills],
  );
  assert.equal((await finish("reading")).reason, "section_incomplete");
  // An old approved Writing completion must not grant homework for the revised course.
  await db.query(
    "INSERT INTO classroom_publications(lesson_id,version,content_hash,reviewed_by) VALUES('g10-u1-writing','point-first-v1',repeat('b',64),$1)",
    [alice],
  );
  await db.query(
    "INSERT INTO unit_section_learning(user_id,grade,unit,course_version,skill,lesson_version,content_hash,answers,practised,completed_at) VALUES($1,10,1,'g10-u1-course-v1','writing','point-first-v1',repeat('b',64),'{}',true,now())",
    [alice],
  );
  await assert.rejects(
    () =>
      db.query(
        "SELECT save_unit_section($1,'writing','point-first-v1',repeat('b',64),'{}',true,true)",
        [alice],
      ),
    /Invalid section/,
  );
  for (let i = 0; i < skills.length; i++) {
    await save(skills[i], counts[i]);
    if (skills[i] === "listening")
      assert.equal((await finish("listening", false)).reason, "practice_required");
    assert.equal((await finish(skills[i])).ok, true);
    const n = (
      await db.query("SELECT count(*)::int n FROM unit_homework WHERE user_id=$1", [alice])
    ).rows[0].n;
    assert.equal(n, i === 5 ? 1 : 0, "Homework must wait for all six sections");
  }
  assert.equal((await finish("writing")).ok, true);
  assert.equal(
    (await db.query("SELECT count(*)::int n FROM unit_homework")).rows[0].n,
    1,
    "Idempotent assignment",
  );
  await db.exec("RESET ROLE");
  await db.query("UPDATE profiles SET status='banned' WHERE id=$1", [bob]);
  await db.exec("SET ROLE service_role");
  assert.equal((await finish("reading", true, bob)).reason, "forbidden");
  await db.exec("RESET ROLE");
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [bob]);
  await db.exec("SET ROLE authenticated");
  assert.equal((await db.query("SELECT * FROM unit_homework")).rows.length, 0);
  assert.equal((await db.query("SELECT * FROM unit_section_learning")).rows.length, 0);
  await assert.rejects(() => finish("reading"), /permission denied/);
  await assert.rejects(
    () =>
      db.query(
        "INSERT INTO unit_homework(user_id,grade,unit,course_version) VALUES($1,10,1,'g10-u1-course-v1')",
        [bob],
      ),
    /permission denied/,
  );
  await db.exec("RESET ROLE");
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [alice]);
  await db.exec("SET ROLE authenticated");
  assert.equal((await db.query("SELECT * FROM unit_homework")).rows.length, 1);
  assert.equal((await db.query("SELECT * FROM unit_section_learning")).rows.length, 6);
  await db.exec("RESET ROLE; SET ROLE anon");
  await assert.rejects(() => db.query("SELECT * FROM unit_homework"), /permission denied/);
  await db.exec("RESET ROLE; SET ROLE service_role");
  await db.query(
    "SELECT save_classroom_progress($1,'g11-u12-grammar','rule-first-v1',0,0,'{}',0,24)",
    [alice],
  );
  await assert.rejects(
    () =>
      db.query(
        "SELECT save_classroom_progress($1,'g11-u13-grammar','rule-first-v1',0,0,'{}',0,24)",
        [alice],
      ),
    /Invalid progress/,
  );
  await db.exec("RESET ROLE");
  for (const file of ["0024_restrict_classroom_publications", "0035_grade12_unit1_classroom"])
    await db.exec(await readFile(`drizzle/migrations/${file}.sql`, "utf8"));
  await db.exec("GRANT SELECT ON public.profiles TO service_role; SET ROLE service_role");
  const counts12 = [136, 44, 3, 16, 16, 16];
  const finish12 = async (skill, steps, practised = true) =>
    (
      await db.query(
        "SELECT save_grade12_unit1_section($1,$2,'g12-u1-teaching-v1',repeat('c',64),'{}',$3,true,$4) AS r",
        [alice, skill, practised, steps],
      )
    ).rows[0].r;
  assert.equal((await finish12("reading", counts12[0])).reason, "teacher_review_required");
  for (const [index, skill] of skills.entries()) {
    const count = counts12[index];
    await db.query(
      "INSERT INTO classroom_publications(lesson_id,version,content_hash,reviewed_by,narration) VALUES($1,'g12-u1-teaching-v1',repeat('c',64),$2,$3::jsonb)",
      [`g12-u1-${skill}`, alice, JSON.stringify(Array(count).fill("Approved recording"))],
    );
    assert.equal((await finish12(skill, count)).reason, "section_incomplete");
    await db.query("SELECT save_classroom_progress($1,$2,'g12-u1-teaching-v1',0,0,$3,0,$4)", [
      alice,
      `g12-u1-${skill}`,
      Array.from({ length: count }, (_, i) => i),
      count,
    ]);
    if (skill === "listening" || skill === "speaking")
      assert.equal((await finish12(skill, count, false)).reason, "practice_required");
    assert.equal((await finish12(skill, count)).ok, true);
    const homework12 = await db.query("SELECT * FROM unit_homework WHERE user_id=$1 AND grade=12", [
      alice,
    ]);
    assert.equal(homework12.rows.length, index === 5 ? 1 : 0);
  }
  await assert.rejects(
    () =>
      db.query(
        "SELECT save_classroom_progress($1,'g12-u2-reading','g12-u1-teaching-v1',0,0,'{}',0,1)",
        [alice],
      ),
    /Invalid progress/,
  );
  assert.equal(
    (await db.query("SELECT count(*)::int as n FROM unit_homework WHERE grade=10")).rows[0].n,
    1,
  );
  await db.exec("RESET ROLE; SET ROLE authenticated");
  await assert.rejects(() => finish12("reading", counts12[0]), /permission denied/);
  await assert.rejects(
    () => db.query("SELECT narration FROM classroom_publications"),
    /permission denied/,
  );
  console.log(
    "Grade 10 and Grade 12 Unit 1 SQL checks passed: all six sections same day, full-progress gate, publication gate, practice gate, idempotent homework, RLS and server-only writes.",
  );
  // Exercise the classroom expansion against the same Unit 1 data and grants.
  await db.exec(`RESET ROLE;
    CREATE TABLE public.lesson_mp3_catalog (
      id text PRIMARY KEY, lesson_id text, grade int, unit int, section text, segment_id text,
      segment_order int, removed_from_lesson boolean DEFAULT false, approved_version uuid,
      script_hash text, script_version text, script_draft text
    );
    CREATE TABLE public.lesson_mp3_versions (
      id uuid PRIMARY KEY, clip_id text, script_hash text, script_text text, status text,
      storage_path text, audio_deleted_at timestamptz, bytes bigint, duration float, last_error text, updated_at timestamptz
    );
    CREATE TABLE public.lesson_mp3_control (
      id int PRIMARY KEY, lease_until timestamptz, blocked_until timestamptz, next_request_at timestamptz
    );
    CREATE TABLE public.lesson_mp3_jobs (
      id int PRIMARY KEY, version_id uuid, clip_id text, engine text, state text,
      lease_until timestamptz, updated_at timestamptz, created_at timestamptz, attempts int, token uuid
    );
    GRANT ALL ON public.lesson_mp3_catalog, public.lesson_mp3_versions TO service_role;
  `);
  for (const file of [
    "0036_teaching_script_review",
    "0038_teaching_clip_controls",
    "0040_grade12_classroom_units",
  ])
    await db.exec(await readFile(`drizzle/migrations/${file}.sql`, "utf8"));
  await db.exec("SET ROLE service_role");
  const unit12 = (skill, practice = true) =>
    db
      .query(
        "SELECT public.save_grade12_unit_section($1,12,$2,'g12-u12-teaching-v1',repeat('d',64),'{}',$3,true,1) AS result",
        [alice, skill, practice],
      )
      .then(({ rows }) => rows[0].result);
  assert.equal((await unit12("reading")).reason, "teacher_review_required");
  const draft = "00000000-0000-4000-8000-000000000012";
  const recording = "00000000-0000-4000-8000-000000000013";
  await db.query(
    "INSERT INTO classroom_script_drafts(lesson_id,revision,narration,reviewed_revision,reviewed_narration,reviewed_by,reviewed_at,saved_by) VALUES('g12-u12-reading',$1,'[\"Published reading\"]',$1,'[\"Published reading\"]',$2,now(),$2)",
    [draft, alice],
  );
  await db.exec(
    "INSERT INTO lesson_mp3_catalog(id,lesson_id,grade,unit,segment_order,script_hash) VALUES('u12-clip','g12-u12-reading',12,12,1,'test')",
  );
  const sync = (publish) =>
    db
      .query(
        "SELECT public.classroom_teaching_audio('g12-u12-reading',$1,'g12-u12-teaching-v1',repeat('d',64),$2::jsonb,$3) AS result",
        [draft, JSON.stringify([{ id: "u12-clip", original: "Published reading" }]), publish],
      )
      .then(({ rows }) => rows[0].result);
  assert.deepEqual(await sync(false), { ok: true });
  assert.deepEqual(await sync(true), { reason: "audio_required", missing: 1 });
  await db.query(
    "INSERT INTO lesson_mp3_versions(id,clip_id,script_hash,status,storage_path,bytes,duration) VALUES($1,'u12-clip','test','approved','u12.mp3',20,1)",
    [recording],
  );
  await db.query("UPDATE lesson_mp3_catalog SET approved_version=$1 WHERE id='u12-clip'", [
    recording,
  ]);
  assert.deepEqual(await sync(true), { ok: true });
  for (const skill of skills) {
    if (skill !== "reading")
      await db.query(
        "INSERT INTO classroom_publications(lesson_id,version,content_hash,reviewed_by,narration) VALUES($1,'g12-u12-teaching-v1',repeat('d',64),$2,'[\"Reviewed\"]')",
        [`g12-u12-${skill}`, alice],
      );
    assert.equal((await unit12(skill)).reason, "section_incomplete");
    const state = (
      await db.query(
        "SELECT save_classroom_progress($1,$2,'g12-u12-teaching-v1',0,0,'{0}',0,1) AS result",
        [alice, `g12-u12-${skill}`],
      )
    ).rows[0].result;
    assert.equal(state.ok, true);
    if (skill === "speaking" || skill === "listening")
      assert.equal((await unit12(skill, false)).reason, "practice_required");
    assert.equal((await unit12(skill)).ok, true);
  }
  assert.deepEqual(
    (await db.query("SELECT unit,course_version FROM unit_homework WHERE grade=12 ORDER BY unit"))
      .rows,
    [
      { unit: 1, course_version: "g12-u1-course-v1" },
      { unit: 12, course_version: "g12-u12-course-v1" },
    ],
  );
  await db.exec("RESET ROLE; SET ROLE authenticated");
  await assert.rejects(() => unit12("reading"), /permission denied/);
  console.log(
    "0040 passed: existing Unit 1 survives, Unit 12 publication pins approved audio, progress and homework stay unit-specific, and students cannot call write RPCs.",
  );
} finally {
  await db.close();
}
