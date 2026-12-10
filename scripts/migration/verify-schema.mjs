import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { readSchema, schemaFiles } from "./schema.mjs";

const require = createRequire(resolve(process.argv[2] ?? "package.json"));
const { PGlite } = require("@electric-sql/pglite");
const db = new PGlite();
try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE SCHEMA storage;
    CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated, anon;
    CREATE TABLE storage.objects(id uuid PRIMARY KEY, name text, bucket_id text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE TABLE storage.buckets(id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql IMMUTABLE AS
      $$ SELECT (string_to_array($1, '/'))[1:array_length(string_to_array($1, '/'),1)-1] $$;
    CREATE PUBLICATION supabase_realtime;
  `);
  for (const path of schemaFiles) {
    try {
      await db.exec(await readSchema(path));
    } catch (error) {
      throw new Error(`Migration failed: ${path}: ${error.message}`);
    }
  }
  const userA = "30000000-0000-4000-8000-000000000001";
  const userB = "30000000-0000-4000-8000-000000000002";
  for (const id of [userA, userB]) {
    await db.query("INSERT INTO auth.users (id, email) VALUES ($1, $2)", [
      id,
      `${id}@example.invalid`,
    ]);
  }
  const roles = await db.query("SELECT role FROM public.user_roles ORDER BY user_id");
  assert.deepEqual(roles.rows, [{ role: "student" }, { role: "student" }]);
  await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = '${userA}';`);
  assert.deepEqual((await db.query("SELECT id FROM public.profiles")).rows, [{ id: userA }]);
  assert.deepEqual((await db.query("SELECT user_id FROM public.user_roles")).rows, [
    { user_id: userA },
  ]);
  await assert.rejects(db.query("UPDATE public.user_roles SET role = 'admin'"), { code: "42501" });
  await assert.rejects(db.query("SELECT * FROM public.lesson_mp3_jobs"), { code: "42501" });
  await assert.rejects(db.query("SELECT * FROM public.jarvis_tasks"), { code: "42501" });
  await assert.rejects(db.query("SELECT public.jarvis_worker_admin_allowed($1)", [userA]), {
    code: "42501",
  });
  const speaking = await db.query("SELECT public.start_speaking_session(1) AS result");
  assert.equal(speaking.rows[0].result.ok, true);
  await db.exec(`SET request.jwt.claim.sub = '${userB}';`);
  assert.deepEqual((await db.query("SELECT id FROM public.speaking_sessions")).rows, []);
  await assert.rejects(db.query("SELECT public.create_classroom('Fixture', 'English')"), {
    message: "Only teachers can create classrooms",
  });
  await db.exec("RESET ROLE");
  await db.query("INSERT INTO public.user_roles(user_id, role) VALUES ($1, 'teacher')", [userA]);
  await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = '${userA}';`);
  const classroom = await db.query(
    "SELECT (public.create_classroom('Fixture', 'English')).teacher_id AS teacher_id",
  );
  assert.deepEqual(classroom.rows, [{ teacher_id: userA }]);
  await db.exec(`SET request.jwt.claim.sub = '${userB}';`);
  assert.deepEqual((await db.query("SELECT id FROM public.classrooms")).rows, []);
  await db.exec("RESET ROLE; SET ROLE service_role");
  assert.equal(
    (await db.query("SELECT public.jarvis_worker_admin_allowed($1) AS allowed", [userA])).rows[0]
      .allowed,
    false,
  );
  await db.exec("RESET ROLE");
  await db.query("INSERT INTO public.user_roles(user_id, role) VALUES ($1, 'admin')", [userA]);
  await db.exec("SET ROLE service_role");
  assert.equal(
    (await db.query("SELECT public.jarvis_worker_admin_allowed($1) AS allowed", [userA])).rows[0]
      .allowed,
    true,
  );
  const mission = await db.query(
    "INSERT INTO public.jarvis_tasks(owner_id, unit, skill) VALUES ($1, 1, 'reading') RETURNING state, background_remaining",
    [userA],
  );
  assert.deepEqual(mission.rows, [{ state: "queued", background_remaining: 0 }]);
  await db.exec("RESET ROLE");
  const unsecured = await db.query(`
    SELECT relname FROM pg_class
    WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p') AND NOT relrowsecurity
  `);
  assert.deepEqual(unsecured.rows, []);

  assert.equal(
    (await db.query("SELECT count(*)::int AS count FROM storage.buckets WHERE NOT public")).rows[0]
      .count,
    5,
  );
  console.log(
    `PASS: ${schemaFiles.length} SQL files, private buckets, auth lifecycle, student/teacher/admin permissions, speaking isolation, RLS and manual-only JARVIS defaults`,
  );
} finally {
  await db.close();
}
