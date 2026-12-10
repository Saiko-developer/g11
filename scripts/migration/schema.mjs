import { readFile } from "node:fs/promises";

const root = new URL("../../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");
const journal = JSON.parse(await read("drizzle/migrations/meta/_journal.json"));
export const schemaFiles = [
  ".lovable_tmp_schema.sql",
  "scripts/migration/baseline/0001_support_and_announcements.sql",
  "scripts/migration/baseline/0002_restore_speaking_practice.sql",
  "scripts/migration/baseline/0003_document_speaking_sessions.sql",
  "scripts/migration/baseline/0004_admin_account_integrity.sql",
  ...journal.entries.flatMap(({ tag }) => [
    `drizzle/migrations/${tag}.sql`,
    ...(tag === "0016_audio_script_drafts"
      ? ["scripts/migration/baseline/restore-audio-draft-ddl.sql"]
      : []),
  ]),
  "drizzle/migrations/0051_grade12_study_scheduler.sql",
  "drizzle/migrations/0052_grade12_telegram.sql",
  "drizzle/migrations/0053_grade12_telegram_notifications.sql",
  "drizzle/migrations/0054_jarvis_tasks.sql",
  "drizzle/migrations/0055_jarvis_background.sql",
  "scripts/migration/storage.sql",
];

const selfTransactional = new Set([
  "drizzle/migrations/0052_grade12_telegram.sql",
  "drizzle/migrations/0053_grade12_telegram_notifications.sql",
]);

export async function readSchema(path) {
  const sql = await read(path);
  if (!selfTransactional.has(path)) return sql;
  const contents = /^BEGIN;\s*([\s\S]*?)\s*COMMIT;\s*$/i.exec(sql);
  if (!contents) throw new Error(`Unexpected transaction wrapper in ${path}`);
  return contents[1];
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  for (const path of schemaFiles) {
    process.stdout.write(`\\echo Applying ${path}\n${await readSchema(path)}\n`);
  }
}
