import { examQuestions, isExamPaperId } from "@/lib/saved-exams";
import type { MockExamPaper } from "@/lib/mockExam";

export type AccountProfile = {
  id: string;
  email?: string;
  user_metadata: { full_name?: string; avatar_url?: string };
};
export type OfflineGrant = { account: AccountProfile; verifiedAt: number };
export const OFFLINE_WINDOW = 7 * 86400000;
export function validOfflineGrant(grant: OfflineGrant | undefined, now = Date.now()) {
  return (
    !!grant &&
    typeof grant.account?.id === "string" &&
    Number.isFinite(grant.verifiedAt) &&
    grant.verifiedAt <= now &&
    now - grant.verifiedAt < OFFLINE_WINDOW
  );
}

export const recordKinds = [
  "paper",
  "grammar",
  "practiceSet",
  "completion",
  "activity",
  "attempt",
  "draft",
  "result",
  "classroom",
  "board",
  "snapshot",
] as const;
export type Kind = (typeof recordKinds)[number];
export type LearningRecord<T = unknown> = {
  uid: string;
  id: string;
  data: T;
  updatedAt: number;
  grade?: number;
  unit?: number;
  revision?: number;
};
export type Operation = {
  uid: string;
  id: string;
  kind: Kind;
  recordId: string;
  data: unknown;
  queuedAt: number;
  status: "pending";
};
export type Change = {
  kind: Kind;
  record_id: string;
  revision: number;
  data: unknown;
  deleted: boolean;
};
export type Acknowledgment = {
  id: string;
  recordId: string;
  kind: Kind;
  data: unknown;
  revision: number | null;
};
export type SyncMetadata = { cursor: number; prepared: boolean };
const DB = "saya-academy-learning";
const VERSION = 1;
const storeNames = [...recordKinds, "accounts", "meta", "queue"];
let connection: Promise<IDBDatabase> | undefined;
let owner: string | undefined;
let generation = 0;
let storageUnavailable = false;
const localListeners = new Set<() => void>();
let channel: BroadcastChannel | undefined;

export function subscribeLearning(callback: () => void) {
  if (!channel && typeof BroadcastChannel !== "undefined" && typeof window !== "undefined") {
    channel = new BroadcastChannel(DB);
    channel.onmessage = () => localListeners.forEach((listener) => listener());
  }
  localListeners.add(callback);
  return () => {
    localListeners.delete(callback);
  };
}
export function notifyLearning() {
  localListeners.forEach((listener) => listener());
  channel?.postMessage("changed");
}
export function learningStorageUnavailable() {
  return storageUnavailable;
}

function database() {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB, VERSION);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(Error("Close other Academy tabs to prepare storage."));
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const name of storeNames) {
          const records = recordKinds.some((kind) => kind === name);
          const store = db.createObjectStore(name, {
            keyPath: records || name === "queue" ? ["uid", "id"] : "id",
          });
          if (records || name === "queue") store.createIndex("uid", "uid");
          if (records) {
            for (const key of ["id", "grade", "unit", "updatedAt"])
              store.createIndex(key, ["uid", key]);
          }
          if (name === "queue") store.createIndex("status", ["uid", "status", "queuedAt"]);
        }
      };
      request.onsuccess = () => {
        request.result.onversionchange = () => {
          request.result.close();
          connection = undefined;
        };
        resolve(request.result);
      };
    }).catch((error) => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

function request<T>(pending: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    pending.onsuccess = () => resolve(pending.result);
    pending.onerror = () => reject(pending.error);
  });
}

async function transact<T>(
  names: string[],
  mode: IDBTransactionMode,
  run: (tx: IDBTransaction) => Promise<T> | T,
) {
  try {
    const db = await database();
    const tx = db.transaction(names, mode);
    const complete = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? Error("Learning storage transaction cancelled."));
    });
    let value: T;
    try {
      [value] = await Promise.all([run(tx), complete]);
    } catch (error) {
      try {
        tx.abort();
      } catch {
        /* The transaction already ended. */
      }
      await complete.catch(() => {});
      throw error;
    }
    if (storageUnavailable) {
      storageUnavailable = false;
      notifyLearning();
    }
    return value;
  } catch (error) {
    if (!storageUnavailable) {
      storageUnavailable = true;
      notifyLearning();
    }
    throw error;
  }
}

export function setLearningOwner(uid?: string) {
  if (owner !== uid) {
    owner = uid;
    generation++;
  }
}

export async function restoreGrant() {
  return transact(["accounts"], "readonly", async (tx) => {
    const entry = await request(tx.objectStore("accounts").get("active"));
    return entry?.grant as OfflineGrant | undefined;
  });
}

export async function storeGrant(grant?: OfflineGrant) {
  await transact(["accounts"], "readwrite", (tx) => {
    const profiles = tx.objectStore("accounts");
    if (grant) {
      profiles.put({ id: grant.account.id, grant });
      profiles.put({ id: "active", grant });
    } else {
      profiles.delete("active");
    }
  });
}

function validRecord(kind: Kind, record: LearningRecord) {
  if (!visible(record)) return false;
  const value = record.data as Record<string, unknown>;
  if (kind === "paper" || kind === "practiceSet")
    return (
      !!value.paper &&
      typeof (value.paper as { title?: unknown }).title === "string" &&
      Array.isArray((value.paper as { sections?: unknown }).sections)
    );
  if (kind === "grammar") return typeof value.title === "string" && Array.isArray(value.items);
  if (kind === "completion")
    return (
      typeof value.grade === "number" &&
      typeof value.unit === "number" &&
      typeof value.skill === "string"
    );
  if (kind === "attempt")
    return (
      typeof value.question === "string" &&
      typeof value.answer === "string" &&
      typeof value.correct === "boolean"
    );
  if (kind === "classroom")
    return Array.isArray(value.completed) && typeof value.cursor === "number";
  if (kind === "activity") return value.value === true || typeof value.value === "number";
  return true;
}

export async function learningList<T>(uid: string, kind: Kind): Promise<LearningRecord<T>[]> {
  if (uid !== owner) return [];
  const epoch = generation;
  const rows = await transact([kind], "readonly", (tx) =>
    request(tx.objectStore(kind).index("uid").getAll(uid)),
  );
  return epoch === generation ? rows.filter((row) => validRecord(kind, row)) : [];
}

export async function getLearning<T>(uid: string, kind: Kind, id: string): Promise<T | undefined> {
  if (uid !== owner) return;
  const epoch = generation;
  const row = await transact([kind], "readonly", (tx) =>
    request(tx.objectStore(kind).get([uid, id])),
  );
  return epoch === generation && validRecord(kind, row) ? (row.data as T) : undefined;
}

function visible(record: LearningRecord) {
  return (
    record && typeof record.uid === "string" && typeof record.id === "string" && record.data != null
  );
}
function indexed(uid: string, id: string, data: unknown, revision?: number): LearningRecord {
  const fields = data as { grade?: unknown; unit?: unknown; paper?: { grade?: unknown } } | null;
  const grade = Number(fields?.grade ?? fields?.paper?.grade);
  const unit = Number(fields?.unit);
  return {
    uid,
    id,
    data,
    updatedAt: Date.now(),
    revision,
    grade: Number.isFinite(grade) ? grade : undefined,
    unit: Number.isFinite(unit) ? unit : undefined,
  };
}

export async function putLearning<T>(
  uid: string,
  kind: Kind,
  id: string,
  data: T,
  sync = false,
  operationId?: string,
) {
  await writeLearning(uid, kind, [{ id, data, operationId }], sync);
}

export async function saveCheckpointSubmission(uid: string, rows: { id: string; data: unknown }[]) {
  if (uid !== owner) throw Error("The active learning account changed.");
  const epoch = generation;
  await writeLearning(uid, "draft", rows, true);
  if (epoch !== generation) throw Error("The active learning account changed.");
}

async function writeLearning(
  uid: string,
  kind: Kind,
  rows: { id: string; data: unknown; operationId?: string }[],
  sync: boolean,
) {
  if (uid !== owner || !rows.length) return;
  const epoch = generation;
  let changed = false;
  await transact(sync ? [kind, "queue"] : [kind], "readwrite", async (tx) => {
    if (epoch !== generation) return;
    const records = tx.objectStore(kind);
    for (const { id, data, operationId } of rows) {
      const prior = await request(records.get([uid, id]));
      if (kind === "activity" && prior?.data) {
        const old = prior.data.value;
        const next = (data as { value?: unknown }).value;
        if (next === true || (typeof old === "number" && typeof next === "number" && old >= next))
          continue;
      }
      if (kind === "attempt" && prior?.data?.correct) continue;
      records.put(indexed(uid, id, data, prior?.revision));
      changed = true;
      if (sync) {
        const operation: Operation = {
          uid,
          id: operationId ?? crypto.randomUUID(),
          kind,
          recordId: id,
          data,
          queuedAt: Date.now(),
          status: "pending",
        };
        const queue = tx.objectStore("queue");
        if (kind === "classroom") {
          const queued = await request<Operation[]>(queue.index("uid").getAll(uid));
          for (const old of queued)
            if (old.kind === kind && old.recordId === id) queue.delete([uid, old.id]);
        }
        queue.put(operation);
      }
    }
    if (rows.length > 1 && epoch !== generation) throw Error("The active learning account changed.");
  });
  if (changed) notifyLearning();
}

export async function putUnversionedLearning(
  uid: string,
  kind: Kind,
  rows: { id: string; data: unknown }[],
) {
  if (uid !== owner || !rows.length) return;
  const epoch = generation;
  await transact([kind], "readwrite", async (tx) => {
    const store = tx.objectStore(kind);
    for (const { id, data } of rows) {
      if (epoch !== generation) return;
      const existing = await request(store.get([uid, id]));
      if (!existing) store.put(indexed(uid, id, data));
    }
  });
  notifyLearning();
}

export async function pendingOperations(uid: string, limit = 20) {
  if (uid !== owner) return [];
  const range = IDBKeyRange.bound([uid, "pending", 0], [uid, "pending", Number.MAX_SAFE_INTEGER]);
  return transact(["queue"], "readonly", (tx) =>
    request<Operation[]>(tx.objectStore("queue").index("status").getAll(range, limit)),
  );
}

export async function pendingClassroom(uid: string, id: string) {
  if (uid !== owner) return;
  return transact(["queue"], "readonly", async (tx) => {
    const operations = await request<Operation[]>(tx.objectStore("queue").index("uid").getAll(uid));
    return operations.find((op) => op.kind === "classroom" && op.recordId === id);
  });
}

export async function syncMetadata(uid: string): Promise<SyncMetadata> {
  if (uid !== owner) return { cursor: 0, prepared: false };
  const value = await transact(["meta"], "readonly", (tx) =>
    request(tx.objectStore("meta").get("sync:" + uid)),
  );
  return value?.data ?? { cursor: 0, prepared: false };
}

export async function commitChanges(
  uid: string,
  changes: Change[],
  next?: SyncMetadata,
  acknowledged: Acknowledgment[] = [],
) {
  if (uid !== owner) return;
  const epoch = generation;
  const records = [
    ...changes,
    ...acknowledged.flatMap((item) =>
      item.revision === null
        ? []
        : [
            {
              kind: item.kind,
              record_id: item.recordId,
              revision: item.revision,
              data: item.data,
              deleted: item.data === null,
            },
          ],
    ),
  ];
  let changed = false;
  await transact(
    [...new Set<string>(["meta", "queue", ...records.map((change) => change.kind)])],
    "readwrite",
    async (tx) => {
      if (epoch !== generation) return;
      const meta = tx.objectStore("meta");
      const key = "sync:" + uid;
      const stored = await request(meta.get(key));
      const queue = tx.objectStore("queue");
      acknowledged.forEach(({ id }) => queue.delete([uid, id]));
      const pending = new Set(
        (await request<Operation[]>(queue.index("uid").getAll(uid))).map((op) =>
          JSON.stringify([op.kind, op.recordId]),
        ),
      );
      for (const change of records) {
        if (pending.has(JSON.stringify([change.kind, change.record_id]))) continue;
        const store = tx.objectStore(change.kind);
        const prior = await request(store.get([uid, change.record_id]));
        if ((prior?.revision ?? 0) >= change.revision) continue;
        if (change.deleted) {
          store.put(indexed(uid, change.record_id, null, change.revision));
        } else {
          store.put(indexed(uid, change.record_id, change.data, change.revision));
        }
        changed = true;
      }
      if (next && next.cursor >= (stored?.data.cursor ?? 0)) {
        meta.put({ id: key, data: next });
        changed ||= next.prepared !== stored?.data.prepared;
      }
    },
  );
  if (changed || acknowledged.length) notifyLearning();
}

export async function readLearning<T>(uid: string, name: string): Promise<T | undefined> {
  try {
    return await getLearning<T>(
      uid,
      name.startsWith("classroom-board:") ? "board" : "snapshot",
      name,
    );
  } catch {
    return undefined;
  }
}
export async function saveLearning<T>(uid: string, name: string, data: T) {
  try {
    await putLearning(uid, name.startsWith("classroom-board:") ? "board" : "snapshot", name, data);
  } catch {
    /* The status panel reports the storage failure. */
  }
}
export async function learningRead<T>(
  uid: string,
  name: string,
  load: () => Promise<T>,
): Promise<T> {
  const cached = await readLearning<T>(uid, name);
  if (cached !== undefined) return cached;
  if (!navigator.onLine || uid !== owner)
    throw Error("This content has not been prepared on this device.");
  const data = await load();
  await saveLearning(uid, name, data);
  return data;
}

function legacyRecords(uid: string) {
  const records: { key: string; kind: Kind; id: string; data: unknown; sync?: boolean }[] = [];
  const cache = "saya-offline-learning-v1:" + uid + ":";
  const grammar = "grammar-gen-account:" + uid + ":";
  const activity = "lesson-section-activity:v1:" + uid;
  const attempt = "saya-exercise-progress-v2:" + uid + ":";
  const topic = "saya-topic-progress-v1:" + uid;
  const practiceDraft = "saya-practice-attempt:" + uid + ":";
  let keys: string[];
  try {
    keys = Object.keys(localStorage);
  } catch {
    return records;
  }
  for (const key of keys) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      if (key.startsWith(cache)) {
        const name = key.slice(cache.length);
        const data = JSON.parse(raw)?.data;
        if (data == null || name.includes("-list:")) continue;
        if (name.startsWith("saved-exam:")) {
          const id = name.slice("saved-exam:".length);
          const paper = data.paper as MockExamPaper | undefined;
          if (
            isExamPaperId(id) &&
            typeof paper?.title === "string" &&
            Array.isArray(paper.sections)
          ) {
            records.push({
              key,
              kind: "paper",
              id,
              data: {
                id,
                unit: paper.units?.[0] ?? paper.unit,
                created_at: data.createdAt,
                paper: examQuestions(paper),
              },
            });
          }
        } else {
          records.push({
            key,
            kind: name.startsWith("classroom-board:") ? "board" : "snapshot",
            id: name,
            data,
          });
        }
      } else if (key.startsWith(grammar)) {
        const data = JSON.parse(raw);
        if (
          Array.isArray(data?.items) &&
          data.items.some(
            (item: { text?: unknown; answer?: unknown }) =>
              typeof item?.text === "string" && typeof item?.answer === "string",
          )
        ) {
          const source = key.slice(grammar.length);
          const tail = source.split(":");
          records.push({
            key,
            kind: "grammar",
            id: "legacy:" + source,
            data: {
              ...data,
              source,
              title: data.title ?? tail.slice(2, -1).join(":"),
              instructions: data.instructions ?? tail.at(-1),
            },
            sync: true,
          });
        }
      } else if (key === topic) {
        for (const [id, value] of Object.entries(JSON.parse(raw))) {
          if (value === true)
            records.push({
              key,
              kind: "activity",
              id: "g12-topic:" + id,
              data: { value },
              sync: true,
            });
        }
      } else if (key.startsWith(practiceDraft)) {
        const data = JSON.parse(raw);
        if (data?.answers && data?.checked)
          records.push({
            key,
            kind: "draft",
            id: "practice-set-draft:" + key.slice(practiceDraft.length),
            data,
          });
      } else if (key === activity) {
        for (const [id, value] of Object.entries(JSON.parse(raw))) {
          if (value === true || (typeof value === "number" && value > 0 && value < 1))
            records.push({ key, kind: "activity", id, data: { value }, sync: true });
        }
      } else if (key.startsWith(attempt)) {
        const [unit, skill] = key.slice(attempt.length).split(":");
        for (const [question, value] of Object.entries(JSON.parse(raw))) {
          const row = value as { answer?: unknown; correct?: unknown; pending?: boolean };
          if (typeof row?.answer !== "string" || typeof row.correct !== "boolean") continue;
          const id = JSON.stringify([10, Number(unit), skill, "textbook-v1", question]);
          records.push({
            key,
            kind: "attempt",
            id,
            data: {
              grade: 10,
              unit: Number(unit),
              skill,
              question,
              scope: "textbook-v1",
              answer: row.answer,
              correct: row.correct,
            },
            sync: true,
          });
        }
      }
    } catch {
      /* Invalid legacy entries remain untouched. */
    }
  }
  return records;
}

export async function migrateLearning(uid: string) {
  const records = legacyRecords(uid);
  if (!records.length || uid !== owner) return;
  const epoch = generation;
  const raw = new Map(records.map(({ key }) => [key, localStorage.getItem(key)]));
  await transact(
    [...new Set<string>(["queue", "meta", ...records.map(({ kind }) => kind)])],
    "readwrite",
    async (tx) => {
      if (epoch !== generation) return;
      const meta = tx.objectStore("meta");
      const marker = "legacy:" + uid;
      const migrated = new Set<string>((await request(meta.get(marker)))?.keys ?? []);
      for (const { key, kind, id, data, sync } of records) {
        const store = tx.objectStore(kind);
        if (migrated.has(key) || visible(await request(store.get([uid, id])))) continue;
        store.put(indexed(uid, id, data));
        if (sync)
          tx.objectStore("queue").put({
            uid,
            id: crypto.randomUUID(),
            kind,
            recordId: id,
            data,
            queuedAt: Date.now(),
            status: "pending",
          } satisfies Operation);
      }
      meta.put({ id: marker, keys: [...migrated, ...raw.keys()] });
    },
  );
  if (epoch === generation) {
    for (const [key, value] of raw)
      if (localStorage.getItem(key) === value) localStorage.removeItem(key);
  }
  notifyLearning();
}
