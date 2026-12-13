import { migrateStudyProfile } from "@/lib/personal-study-profile";
import type { MockExamPaper } from "@/lib/mockExam";
import { examQuestions } from "@/lib/saved-exams";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import {
  commitChanges,
  learningStorageUnavailable,
  migrateLearning,
  pendingOperations,
  putUnversionedLearning,
  readLearning,
  recordKinds,
  saveLearning,
  subscribeLearning,
  syncMetadata,
  type Acknowledgment,
  type Change,
  type Operation,
} from "@/lib/offline-learning";

export type SyncStatus = {
  state: "waiting" | "syncing" | "idle" | "incomplete" | "storage";
  prepared: boolean;
  pending: boolean;
};
export const initialSyncStatus: SyncStatus = { state: "waiting", prepared: false, pending: false };
const INTERVAL = 120_000;
const PAGE_SIZE = 12;

export async function uploadClassroomProgress(
  uid: string,
  operation: Operation,
  signal?: AbortSignal,
) {
  const token = (await supabase.auth.getSession()).data.session;
  if (token?.user.id !== uid || signal?.aborted)
    throw Error("Online classroom verification required.");
  const response = await fetch("/api/classroom", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token.access_token}` },
    body: JSON.stringify({
      ...(operation.data as object),
      action: "save",
      operationId: operation.id,
      accountId: uid,
    }),
    signal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(25000)]),
  });
  if (!response.ok) throw Error("Classroom synchronization incomplete.");
  const ack = (await response.json()) as Acknowledgment;
  if (ack.id !== operation.id || ack.kind !== "classroom")
    throw Error("Invalid classroom acknowledgment.");
  if (!signal?.aborted) {
    await commitChanges(uid, [], undefined, [ack]);
    window.dispatchEvent(
      new CustomEvent("academy-classroom-saved", {
        detail: { uid, id: ack.recordId, data: ack.data },
      }),
    );
  }
}

// Older Lovable installations can still read the original libraries while the RPC migration rolls out.
async function prepareLegacyLibrary(uid: string, signal: AbortSignal) {
  const marker = "legacy-library-at";
  const prior = await readLearning<number>(uid, marker);
  if (prior && Date.now() - prior < 86400000) return;
  let after: string | undefined;
  for (;;) {
    if (signal.aborted || !navigator.onLine) return;
    let query = supabase
      .from("exam_generations")
      .select("id,unit,paper,created_at")
      .eq("user_id", uid)
      .order("id")
      .limit(PAGE_SIZE);
    if (after) query = query.gt("id", after);
    const { data, error } = await query.abortSignal(
      AbortSignal.any([signal, AbortSignal.timeout(25000)]),
    );
    if (error) throw error;
    const rows = data.map((row) => {
      const paper = row.paper as unknown as MockExamPaper;
      const practice = paper?.configKey?.includes("|practice-set:");
      return {
        id: row.id,
        practice,
        data: { ...row, paper: practice ? paper : examQuestions(paper) },
      };
    });
    if (signal.aborted) return;
    await putUnversionedLearning(
      uid,
      "paper",
      rows.filter((row) => !row.practice),
    );
    await putUnversionedLearning(
      uid,
      "practiceSet",
      rows.filter((row) => row.practice),
    );
    if (data.length < PAGE_SIZE) break;
    after = data.at(-1)?.id;
  }
  const completions = await supabase
    .from("lesson_section_completions")
    .select("grade,unit,skill")
    .eq("user_id", uid)
    .abortSignal(AbortSignal.any([signal, AbortSignal.timeout(25000)]));
  if (!completions.error && !signal.aborted) {
    await putUnversionedLearning(
      uid,
      "completion",
      completions.data.map((data) => ({ id: `${data.grade}:${data.unit}:${data.skill}`, data })),
    );
  }
  let previous = "";
  for (;;) {
    if (signal.aborted || !navigator.onLine) return;
    const query = supabase
      .from("exam_submissions")
      .select("id,unit,created_at,paper_title,score,total_marks,result,image_paths")
      .eq("user_id", uid)
      .order("id")
      .limit(PAGE_SIZE);
    if (previous) query.gt("id", previous);
    const { data, error } = await query.abortSignal(
      AbortSignal.any([signal, AbortSignal.timeout(25000)]),
    );
    if (error || signal.aborted) return;
    await putUnversionedLearning(
      uid,
      "result",
      data.map((row) => ({ id: row.id, data: row })),
    );
    if (data.length < PAGE_SIZE) break;
    previous = data.at(-1)!.id;
  }
  let priorAttempt = "";
  for (;;) {
    if (signal.aborted || !navigator.onLine) return;
    const query = supabase
      .from("practice_attempts")
      .select("id,unit,skill,question_key,answer,correct")
      .eq("user_id", uid)
      .order("id")
      .limit(60);
    if (priorAttempt) query.gt("id", priorAttempt);
    const { data, error } = await query.abortSignal(
      AbortSignal.any([signal, AbortSignal.timeout(25000)]),
    );
    if (error || signal.aborted) return;
    await putUnversionedLearning(
      uid,
      "attempt",
      data.map((row) => {
        const question = row.question_key;
        const scope = "textbook-v1";
        return {
          id: JSON.stringify([10, row.unit, row.skill, scope, question]),
          data: {
            grade: 10,
            unit: row.unit,
            skill: row.skill,
            scope,
            question,
            answer: row.answer,
            correct: row.correct,
          },
        };
      }),
    );
    if (data.length < 60) break;
    priorAttempt = data.at(-1)!.id;
  }
  if (!signal.aborted) await saveLearning(uid, marker, Date.now());
}

export function startLearningSync(
  uid: string,
  onlineAuthorized: boolean,
  publish: (value: SyncStatus) => void,
) {
  const stopper = new AbortController();
  const { signal } = stopper;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let last = 0;
  let retries = 0;
  let classroomFailures = false;
  let state = initialSyncStatus;
  function report(update: Partial<SyncStatus>) {
    if (signal.aborted) return;
    state = { ...state, ...update };
    publish(state);
  }
  async function refresh() {
    try {
      const [metadata, operations] = await Promise.all([
        syncMetadata(uid),
        pendingOperations(uid, 1),
      ]);
      report({ prepared: metadata.prepared, pending: operations.length > 0 });
    } catch {
      report({ state: "storage" });
    }
  }
  function schedule(delay: number) {
    if (timer) clearTimeout(timer);
    if (signal.aborted || document.hidden || !onlineAuthorized || !navigator.onLine) return;
    timer = setTimeout(() => {
      timer = undefined;
      void run();
    }, delay);
  }
  async function upload() {
    for (let page = 0; page < 8 && !signal.aborted; page++) {
      const pending = await pendingOperations(uid);
      if (!pending.length) return;
      const classroom = pending.find((operation) => operation.kind === "classroom");
      if (classroom && !classroomFailures) {
        try {
          await uploadClassroomProgress(uid, classroom, signal);
        } catch {
          classroomFailures = true;
        }
      }
      const batch: Pick<Operation, "id" | "recordId" | "kind" | "data">[] = [];
      let bytes = 0;
      for (const { id, recordId, kind, data } of pending) {
        if (kind === "classroom") continue;
        const item = { id, recordId, kind, data };
        bytes += new TextEncoder().encode(JSON.stringify(item)).length;
        if (batch.length && bytes > 750_000) break;
        batch.push(item);
      }
      if (signal.aborted) return;
      if (!batch.length) {
        if (classroomFailures) return;
        continue;
      }
      const response = await supabase
        .rpc("academy_learning_push", {
          p_user: uid,
          p_operations: batch as unknown as Json,
        })
        .abortSignal(AbortSignal.any([signal, AbortSignal.timeout(20_000)]));
      if (response.error) throw response.error;
      const ack = response.data as Acknowledgment[];
      if (
        !Array.isArray(ack) ||
        ack.length !== batch.length ||
        ack.some((item, index) => item.id !== batch[index].id || !recordKinds.includes(item.kind))
      )
        throw Error("Incomplete learning acknowledgment.");
      if (!signal.aborted) await commitChanges(uid, [], undefined, ack);
    }
  }
  async function pull() {
    let { cursor, prepared } = await syncMetadata(uid);
    for (let page = 0; page < 10 && !signal.aborted; page++) {
      const response = await supabase
        .rpc("academy_learning_pull", {
          p_user: uid,
          p_cursor: cursor,
        })
        .abortSignal(AbortSignal.any([signal, AbortSignal.timeout(25_000)]));
      if (response.error) throw response.error;
      const changes = response.data as Change[];
      if (
        !changes.every(
          (change) =>
            recordKinds.includes(change.kind) &&
            Number.isSafeInteger(change.revision) &&
            change.revision > cursor,
        )
      ) {
        throw Error("Invalid learning cursor.");
      }
      cursor = changes.at(-1)?.revision ?? cursor;
      prepared ||= changes.length < PAGE_SIZE;
      if (!signal.aborted) await commitChanges(uid, changes, { cursor, prepared });
      if (changes.length < PAGE_SIZE) return true;
    }
    return false;
  }
  async function run() {
    if (running || signal.aborted || !onlineAuthorized || !navigator.onLine || document.hidden)
      return;
    running = true;
    const work = async () => {
      if (signal.aborted) return;
      classroomFailures = false;
      report({ state: "syncing" });
      await upload();
      const complete = await pull();
      if (complete && !signal.aborted) await migrateStudyProfile(uid);
      const hasPending = (await pendingOperations(uid, 1)).length > 0;
      await refresh();
      report({ state: classroomFailures ? "incomplete" : complete ? "idle" : "syncing" });
      last = Date.now();
      retries = classroomFailures ? Math.min(7, retries + 1) : 0;
      schedule(
        classroomFailures
          ? Math.min(INTERVAL, 2 ** retries * 1000)
          : complete && !hasPending
            ? INTERVAL
            : 750,
      );
    };
    try {
      if (navigator.locks) {
        await navigator.locks.request(
          "academy-learning:" + uid,
          { ifAvailable: true },
          async (lock) => {
            if (lock) await work();
            else schedule(5000);
          },
        );
      } else {
        await work();
      }
    } catch (error) {
      if (!signal.aborted && (error as { code?: string })?.code === "PGRST202") {
        await prepareLegacyLibrary(uid, signal).catch(() => {});
      }
      report({ state: learningStorageUnavailable() ? "storage" : "incomplete" });
      schedule(Math.min(INTERVAL, 2 ** Math.min(7, ++retries) * 1000) + Math.random() * 500);
    } finally {
      running = false;
    }
  }
  const changed = () => {
    void refresh().then(() => {
      if (!running && state.pending && retries === 0 && onlineAuthorized) schedule(1200);
    });
  };
  const foreground = () => {
    if (!document.hidden && (Date.now() - last >= INTERVAL || state.pending)) schedule(500);
  };
  const unsubscribe = subscribeLearning(changed);
  const online = () => {
    retries = 0;
    schedule(0);
  };
  const offline = () => {
    report({ state: "waiting" });
    if (timer) clearTimeout(timer);
  };
  window.addEventListener("online", online);
  window.addEventListener("offline", offline);
  document.addEventListener("visibilitychange", foreground);
  const contentMutation = () => {
    if (!running && !retries) schedule(600);
  };
  window.addEventListener("academy-cloud-learning-saved", contentMutation);
  void (async () => {
    try {
      await migrateLearning(uid);
      await refresh();
      schedule(0);
    } catch {
      report({ state: "storage" });
    }
  })();
  if (onlineAuthorized && navigator.storage?.persist)
    void navigator.storage.persist().catch(() => {});
  return () => {
    stopper.abort();
    if (timer) clearTimeout(timer);
    unsubscribe();
    window.removeEventListener("online", online);
    window.removeEventListener("offline", offline);
    window.removeEventListener("academy-cloud-learning-saved", contentMutation);
    document.removeEventListener("visibilitychange", foreground);
  };
}

export function cloudLearningSaved() {
  window.dispatchEvent(new Event("academy-cloud-learning-saved"));
}
