import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const { PGlite } = createRequire(process.argv[2] ?? import.meta.url)("@electric-sql/pglite");
const db = new PGlite();
const a = "10000000-0000-4000-8000-000000000001";
const b = "10000000-0000-4000-8000-000000000002";
const c = "10000000-0000-4000-8000-000000000003";
const reply = "20000000-0000-4000-8000-000000000001";
const query = async (sql, params = []) => (await db.query(sql, params)).rows;
const value = async (sql, params = []) => (await query(sql, params))[0]?.value;
const claim = (id, user = a, resume = false) =>
  value("SELECT tutor_vox_claim($1,$2,$3,$4) AS value", [id, user, reply, resume]);
const finish = (id, token, ok = true, safeRetry = false) =>
  value("SELECT tutor_vox_finish($1,$2,$3,0,100,$4) AS value", [id, token, ok, safeRetry]);
const reserve = (id, token, cap, userCap = null, retry = false) =>
  value("SELECT tutor_vox_reserve($1,$2,$3,$4,$5) AS value", [id, token, cap, userCap, retry]);
try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA storage;
    CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(), bucket_id text, name text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
  `);
  const migration = async (tag) => db.exec(await readFile(`drizzle/migrations/${tag}.sql`, "utf8"));
  await migration("0014_permanent_mp3_audio");
  await db.exec(
    execFileSync("git", ["show", "bd5cf58:drizzle/migrations/0016_audio_script_drafts.sql"], {
      encoding: "utf8",
    }),
  );
  await migration("0022_voxcpm2_local_audio");
  await migration("0025_audio_manager_grade12_versions");
  await migration("0028_use_latest_saved_mac_script");
  await migration("0031_voxcpm2_cloud_audio");
  await migration("0032_expand_teaching_script_drafts");
  await db.exec(
    'UPDATE lesson_mp3_control SET vox_cloud_settings=\'{"enabled":true,"dailyRequestLimit":0}\'',
  );
  await migration("0033_adaptive_tutor_voice");

  await db.exec("SET ROLE authenticated");
  await assert.rejects(claim("unauthorized"), /permission denied/i);
  await assert.rejects(query("SELECT * FROM tutor_vox_events"), /permission denied/i);
  await db.exec("RESET ROLE; SET ROLE service_role");
  const setup = await value("SELECT tutor_vox_admin() AS value");
  assert.equal(setup.settings.tutorEnabled, false);
  assert.equal(setup.settings.unlimitedTesting, true);
  await query(`INSERT INTO lesson_mp3_catalog
    (id,grade,unit,lesson_id,section,segment_id,segment_order,script_hash,script_version)
    VALUES ('grammar',10,1,'test-grammar','grammar','0',1,'original','v1')`);

  const first = await claim("first");
  assert.equal(first.state, "claimed");
  assert.equal((await claim("first")).state, "running");
  assert.equal((await claim("second", b)).state, "queued");
  assert.equal((await claim("third", c)).state, "queued");
  assert.equal((await claim("another")).state, "queued");
  assert.equal(await value("SELECT count(*)::int AS value FROM tutor_vox_jobs"), 3);
  assert.equal(await reserve("first", first.token, null), true);
  assert.equal(await reserve("first", first.token, 1), false);
  assert.equal(await reserve("first", first.token, null, 1), false);
  assert.equal(await reserve("first", first.token, null, null, true), true);
  assert.equal(await finish("first", first.token), true);
  assert.equal((await claim("third", c)).state, "queued");

  const second = await claim("second", b);
  assert.equal(second.state, "claimed");
  await value("SELECT lesson_mp3_vox_cloud_enqueue('grammar',$1,true) AS value", [a]);
  assert.equal((await query("SELECT * FROM lesson_mp3_vox_cloud_claim()")).length, 0);
  await finish("second", second.token);
  assert.equal((await claim("third", c)).state, "queued");
  const [fixed] = await query("SELECT * FROM lesson_mp3_vox_cloud_claim()");
  assert.ok(fixed);
  assert.equal((await claim("third", c)).state, "queued");
  assert.equal(
    await value("SELECT lesson_mp3_vox_cloud_reserve($1,$2,2) AS value", [fixed.id, fixed.token]),
    false,
  );
  assert.equal(
    await value("SELECT lesson_mp3_vox_cloud_reserve($1,$2,NULL) AS value", [
      fixed.id,
      fixed.token,
    ]),
    true,
  );
  await value('SELECT lesson_mp3_vox_cloud_step($1,$2,\'{"status":"pending"}\') AS value', [
    fixed.id,
    fixed.token,
  ]);
  const third = await claim("third", c);
  assert.equal(third.state, "claimed");
  assert.equal(await reserve("third", third.token, 3), false);
  await query("UPDATE tutor_vox_jobs SET deadline=now()-interval '1 second' WHERE id='third'");
  assert.equal((await claim("third", c, true)).state, "failed");

  await query("INSERT INTO tutor_vox_jobs(id,owner_id,reply_id) VALUES('cancelled',$1,$2)", [
    b,
    reply,
  ]);
  await value("SELECT tutor_vox_admin(NULL,true) AS value");
  assert.equal((await claim("cancelled", b)).state, "cancelled");
  const retried = await claim("cancelled", b, true);
  assert.equal(retried.state, "claimed");
  assert.equal(await finish("cancelled", retried.token, false, true), true);
  assert.equal((await claim("cancelled", b, true)).state, "failed");
  await query(
    "UPDATE tutor_vox_jobs SET retry_after=now()-interval '1 second' WHERE id='cancelled'",
  );
  assert.equal((await claim("cancelled", b, true)).state, "claimed");
  const stats = await value("SELECT tutor_vox_admin() AS value");
  assert.equal(stats.tutor.submission.count, 2);
  assert.equal(stats.tutor.retry.count, 1);
  assert.equal(stats.fixed.vox_cloud_attempt.count, 1);
  console.log(
    "PASS: migration 0033, RLS and RPC grants, shared lease, FIFO and fixed fairness, duplicate prevention, quotas, cancellation and monitoring.",
  );
} finally {
  await db.close();
}
