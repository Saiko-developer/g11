import { uploadClassroomProgress } from "@/lib/learning-sync";
import { classroomBoardVersion, grade12BoardId, type Grade12BoardSupport } from "@/lib/classroom/grade12-board";
import { useCallback, useEffect, useRef, useState } from "react";
import { isClassroomCancellation, CLASSROOM_PAUSED_NOTICE } from "@/lib/classroom/cancellation";
import { createClassAudioBuffer } from "./class-audio-buffer";
import { getLearning, pendingClassroom, putLearning, readLearning, saveLearning } from "@/lib/offline-learning";
import { readBoardAudio, rememberBoardAudio } from "./board-audio-cache";
import {
  lessonClipCount,
  stepAt,
  emptyProgress,
  type ClassroomProgress,
  type ReadingLesson,
} from "@/lib/classroom/types";

export async function classroomRequest(
  grade: number,
  body: Record<string, unknown>,
  signal?: AbortSignal,
  cachedVersion?: string,
) {
  const controller = new AbortController();
  const cancel = () => controller.abort(signal?.reason);
  if (signal?.aborted) cancel();
  else signal?.addEventListener("abort", cancel, { once: true });
  const deadline = setTimeout(
    () => controller.abort(new Error("ဆရာ့အသံ ပြင်ဆင်မှု ကြာနေပါသည်။ ခဏနားပြီး ပြန်စမ်းပါ။")),
    120000,
  );
  const requestSignal = controller.signal;
  let previewRetries = 0;
  const wait = (milliseconds: number) => new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(requestSignal.reason);
    };
    const timer = setTimeout(() => {
      requestSignal.removeEventListener("abort", abort);
      resolve();
    }, milliseconds);
    if (requestSignal.aborted) abort();
    else requestSignal.addEventListener("abort", abort, { once: true });
  });
  try {
    for (;;) {
      const response = await fetch("/api/classroom", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(cachedVersion ? { "X-Classroom-Cached-Version": cachedVersion } : {}) },
        body: JSON.stringify({ grade, ...body }),
        signal: requestSignal,
      });
      // Only retry a preview bridge refusal explicitly made before the handler ran.
      // Provider failures, quota errors and state-changing actions must not be replayed.
      if ((body.action === "audio" || body.action === "warm_audio") &&
          (response.status === 502 || response.status === 503) && previewRetries < 2) {
        const diagnostic = await response.clone().text();
        if (/Dev server returned 50[23] for POST \/api\/classroom before the app handler ran\./u.test(diagnostic)) {
          await response.body?.cancel();
          previewRetries++;
          await wait(previewRetries * 2000);
          continue;
        }
      }
      if ((body.action === "audio" || body.action === "warm_audio") && response.status === 202) {
        await response.body?.cancel();
        await wait(2000);
        continue;
      }
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(
          data.message ??
            (response.status === 409
              ? "အခြား tab မှ မှတ်တမ်းပြောင်းထားနိုင်ပါသည်။ Refresh လုပ်ပါ။"
              : "အတန်းဝန်ဆောင်မှု ချိတ်ဆက်မရပါ။ ပြန်စမ်းပါ။"),
        );
      }
      return response;
    }
  } finally {
    clearTimeout(deadline);
    signal?.removeEventListener("abort", cancel);
  }
}
async function loadAudio(lesson: ReadingLesson, userId: string, cursor: number, signal: AbortSignal): Promise<Blob | null> {
  const key = { userId, lessonId: lesson.id, version: lesson.version, cursor };
  const cached = await readBoardAudio(key);
  if (signal.aborted) throw signal.reason;
  if (cached) return cached;
  if (!navigator.onLine) {
    throw Error("This recording has not been downloaded on this device.");
  }
  const body = { action: "audio", cursor, ...classroomBoardVersion(lesson), ...((lesson.section || lesson.grade === 12) ? { lessonId: lesson.id } : {}) };
  const response = await classroomRequest(lesson.grade, body, signal);
  if (response.status === 204) return null;
  const blob = await response.blob();
  if (!signal.aborted) void rememberBoardAudio(key, blob, signal);
  return blob;
}

export function useClassroom(
  lesson: ReadingLesson,
  userId?: string,
  range?: { start: number; end: number },
  teacherDialogue = false,
  bufferedClass = false,
) {
  const teacherDialogueRef = useRef(teacherDialogue);
  teacherDialogueRef.current = teacherDialogue;
  const startCursor = range?.start ?? 0;
  const endCursor = range?.end ?? lessonClipCount(lesson);
  const [progress, setProgress] = useState(() => ({ ...emptyProgress(), cursor: startCursor }));
  const current = useRef(progress);
  // Admin drawing review plays the normal approved recording without counting it as study.
  const reviewSnapshot = useRef<ClassroomProgress | null>(null);
  const waitForBoardAudio = lesson.id === grade12BoardId(1, "reading");
  const [boardClock, setBoardClock] = useState<{ cursor: number; seconds: number } | null>(null);
  const [heldBoardCursor, setHeldBoardCursor] = useState<number | null>(null);
  const revision = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [passCompleted, setPassCompleted] = useState(false);
  const [waitingAt, setWaitingAt] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [preparation, setPreparation] = useState({ ready: 0, total: endCursor - startCursor });
  const classBuffer = useRef<ReturnType<typeof createClassAudioBuffer> | null>(null);
  const [manual, setManual] = useState(false);
  const manualRef = useRef(manual);
  manualRef.current = manual;
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saveStatus, setSaveStatus] = useState("Account ထဲ သိမ်းရန် Login ဝင်ပါ။");
  const [published, setPublished] = useState(false);
  const [approvedNarration, setApprovedNarration] = useState<string[]>([]);
  const [approvedSupport, setApprovedSupport] = useState<Array<Grade12BoardSupport | null>>([]);
  const [admin, setAdmin] = useState(false);
  const [contentHash, setContentHash] = useState("");
  const [ready, setReady] = useState(!userId);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [mediaTime, setMediaTime] = useState({ cursor: -1, elapsed: 0, duration: 0, buffered: 0 });
  const mediaCursor = useRef(-1);
  const syncMediaTime = useCallback((a: HTMLAudioElement, cursor: number) => {
    if (audio.current !== a) return;
    const duration = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : 0;
    const elapsed = Number.isFinite(a.currentTime) ? Math.max(0, a.currentTime) : 0;
    let buffered = 0;
    for (let i = 0; i < (a.buffered?.length ?? 0); i++) {
      if (a.buffered.start(i) <= elapsed + 0.1 && a.buffered.end(i) >= elapsed) {
        buffered = a.buffered.end(i);
        break;
      }
    }
    setMediaTime({ cursor, elapsed, duration, buffered: Math.min(duration, buffered) });
  }, []);
  const seekAudio = (seconds: number) => {
    const a = audio.current;
    if (!a || loadingRef.current || mediaCursor.current !== current.current.cursor ||
        !Number.isFinite(seconds) || !Number.isFinite(a.duration) || a.duration <= 0 || a.ended) return;
    const next = Math.max(0, Math.min(seconds, Math.max(0, a.duration - 0.05)));
    try {
      a.currentTime = next;
      current.current = { ...current.current, offset: next };
      syncMediaTime(a, mediaCursor.current);
      if (lesson.readingBoards?.[mediaCursor.current])
        setBoardClock({ cursor: mediaCursor.current, seconds: next });
    } catch { /* Media is not seekable yet. */ }
  };
  const [volume, setVolumeState] = useState(1);
  const [playbackRate, setPlaybackRateState] = useState(1);
  const volumeRef = useRef(1);
  const rateRef = useRef(1);
  const setVolume = (value: number) => {
    if (!Number.isFinite(value)) return;
    const next = Math.max(0, Math.min(1, value));
    volumeRef.current = next;
    setVolumeState(next);
    if (audio.current) audio.current.volume = next;
  };
  const setPlaybackRate = (value: number) => {
    if (!Number.isFinite(value)) return;
    const next = Math.max(0.75, Math.min(1.5, value));
    rateRef.current = next;
    setPlaybackRateState(next);
    if (audio.current) {
      audio.current.defaultPlaybackRate = next;
      audio.current.playbackRate = next;
    }
  };
  const objectUrl = useRef<string | null>(null);
  const generation = useRef(0);
  const active = useRef(true);
  const controller = useRef<AbortController | null>(null);
  const saveQueue = useRef(Promise.resolve());
  const pendingKey = userId ? "saya-classroom-pending-v1:"+userId+":"+lesson.id+":"+lesson.version : "";
  const recordId = JSON.stringify([lesson.id, lesson.version]);
  const stale = useRef(false);
  const loadingRef = useRef(false);
  const playRef = useRef<(cursor: number, offset: number) => Promise<void>>(async () => {});
  const maxCursor = endCursor - 1;
  const totalSteps = lessonClipCount(lesson);
  const endsCard = useCallback(
    (cursor: number) => {
      const { step, parts, partIndex } = stepAt(lesson, cursor);
      return step === "reasoning" && partIndex + 1 === (parts?.length ?? 1);
    },
    [lesson],
  );

  const update = useCallback((next: ClassroomProgress) => {
    current.current = next;
    setProgress(next);
  }, []);
  const pause = useCallback(() => {
    generation.current++;
    controller.current?.abort();
    classBuffer.current?.pausePreparation();
    loadingRef.current = false;
    const a = audio.current;
    if (a) {
      a.pause();
      current.current = {
        ...current.current,
        offset: Number.isFinite(a.currentTime) ? a.currentTime : 0,
      };
    }
    setProgress(current.current);
    setPlaying(false);
    setLoading(false);
    setPreparing(false);
    setNotice("");
  }, []);
  const releaseAudio = useCallback(() => {
    if (audio.current) {
      audio.current.pause();
      audio.current.onended = null;
      audio.current.onprogress = null;
      audio.current.ontimeupdate = null;
      audio.current.onseeked = null;
      audio.current.onloadedmetadata = null;
      audio.current.ondurationchange = null;
      audio.current.src = "";
      audio.current = null;
      mediaCursor.current = -1;
      setMediaTime({ cursor: -1, elapsed: 0, duration: 0, buffered: 0 });
    }
    if (objectUrl.current) {
      URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = null;
    }
  }, []);
  const persist = useCallback(
    (next: ClassroomProgress) => {
      if (!userId || !ready || stale.current || reviewSnapshot.current) return;
      setSaveStatus("သိမ်းနေသည်…");
      const snapshot = {
        ...next, completed: [...next.completed], revision: revision.current,
        grade: lesson.grade, lessonId: lesson.id, ...classroomBoardVersion(lesson),
      };
      saveQueue.current = putLearning(userId, "classroom", recordId, snapshot, true).then(() => {
        if (active.current) setSaveStatus("Progress saved on this device.");
      }).catch(() => {
        if (active.current) setSaveStatus("Device storage unavailable. Progress is not saved.");
      });
    },
    [userId, ready, lesson, recordId],
  );
  const invalidatePlayback = useCallback(() => {
    generation.current++;
    controller.current?.abort();
  }, []);
  useEffect(() => {
    active.current = true;
    reviewSnapshot.current = null;
    setHeldBoardCursor(null);
    loadingRef.current = false;
    setLoading(false);
    setPreparing(false);
    setPlaying(false);
    setReady(!userId);
    setError("");
    setNotice("");
    // Effect replay must create fresh abort controllers, never reuse a disposed buffer.
    const buffer =
      bufferedClass && userId
        ? createClassAudioBuffer({
            start: startCursor,
            end: endCursor,
            warm: async (cursor, signal) => {
              if (await readBoardAudio({ userId, lessonId: lesson.id, version: lesson.version, cursor })) return;
              if (!navigator.onLine) {
                throw Error("This recording has not been downloaded on this device.");
              }
              const response = await classroomRequest(
                lesson.grade,
                {
                  action: "warm_audio",
                  cursor,
                  ...classroomBoardVersion(lesson),
                  ...((lesson.section || lesson.grade === 12) ? { lessonId: lesson.id } : {}),
                },
                signal,
              );
              await response.body?.cancel();
            },
            load: async (cursor, signal) => {
              return loadAudio(lesson, userId, cursor, signal);
            },
          })
        : null;
    classBuffer.current = buffer;
    const abort = new AbortController();
    if (userId) {
      void (async () => {
        try {
          const boardVersion = classroomBoardVersion(lesson).boardVersion;
          const cacheKey = "classroom-player:"+lesson.id+":"+lesson.version;
          const cached = !navigator.onLine ? await readLearning<{progress:ClassroomProgress;published:boolean;narration:string[];support:Grade12BoardSupport[];contentHash:string}>(userId,cacheKey) : undefined;
          if (!navigator.onLine && !cached) throw Error("This classroom has not been prepared on this device.");
          const response = cached ? null : await fetch(
            `/api/classroom?grade=${lesson.grade}${(lesson.section || lesson.grade === 12) ? `&lessonId=${lesson.id}` : ""}${classroomBoardVersion(lesson).boardVersion ? `&boardVersion=${lesson.version}` : ""}`,
            {
              signal: abort.signal,
              cache: "no-store",
            },
          );
          if (response && !response.ok)
            throw new Error("Account မှတ်တမ်း ချိတ်ဆက်မရပါ။ ယာယီ Manual Mode ဖြင့် ဖတ်နိုင်ပါတယ်။");
          const data = cached ? {...cached,admin:false,progress:cached.progress} : await response!.json();
          if (!active.current || abort.signal.aborted) return;
          if (!cached && data.published) {
            saveLearning(userId,cacheKey,{progress:data.progress,published:true,narration:data.narration??[],support:data.support??[],contentHash:data.contentHash});
          }
          let queued = await getLearning<ClassroomProgress & { audio_offset?: number; lessonId?: string }>(
            userId, "classroom", recordId).catch(() => undefined);
          const legacy = localStorage.getItem(pendingKey);
          if (legacy) {
            try {
              const old = JSON.parse(legacy) as ClassroomProgress;
              if (!queued?.lessonId && Number.isInteger(old.cursor) && Array.isArray(old.completed)) {
                const payload = { ...old, grade: lesson.grade, lessonId: lesson.id, ...classroomBoardVersion(lesson) };
                await putLearning(userId, "classroom", recordId, payload, true);
                queued = payload;
              }
              if (localStorage.getItem(pendingKey) === legacy) localStorage.removeItem(pendingKey);
            } catch { /* Keep any legacy progress that could not be migrated. */ }
          }
          if (!active.current || abort.signal.aborted) return;
          const server = data.progress as ClassroomProgress;
          const p = queued ? {
            ...(queued.lessonId || cached || queued.revision > server.revision
              ? { ...queued, offset: queued.audio_offset ?? queued.offset } : server),
            completed: [...new Set([...server.completed, ...queued.completed])],
          } : server;
          const safe = {
            ...p,
            cursor:
              p.cursor >= startCursor && p.cursor <= maxCursor
                ? p.cursor
                : (Array.from({ length: endCursor - startCursor }, (_, i) => startCursor + i).find(
                    (i) => !p.completed.includes(i),
                  ) ?? startCursor),
            completed: p.completed.filter((i) => i >= 0 && i < totalSteps),
            offset: p.cursor >= startCursor && p.cursor <= maxCursor ? p.offset : 0,
          };
          revision.current = safe.revision;
          update(safe);
          setPublished(data.published);
          setApprovedNarration(data.narration ?? []);
          setApprovedSupport(data.support ?? []);
          setAdmin(data.admin);
          setContentHash(data.contentHash);
          setSaveStatus(cached ? "Offline classroom — progress stored on this device." : "Account မှတ်တမ်း ပြန်ယူပြီးပါပြီ။");
          setReady(true);
        } catch (err) {
          if (active.current && !abort.signal.aborted) {
            if (isClassroomCancellation(err))
              setNotice("မှတ်တမ်းချိတ်ဆက်မှု ရပ်သွားပါသည်။ Refresh လုပ်ပြီး မှတ်တမ်းပြန်ယူပါ။");
            else setError(err instanceof Error ? err.message : "Load failed");
            setSaveStatus("Account ထဲ မသိမ်းနိုင်သေးပါ။");
            setManual(true);
          }
        }
      })();
    }
    return () => {
      active.current = false;
      abort.abort();
      invalidatePlayback();
      releaseAudio();
      buffer?.dispose();
      if (classBuffer.current === buffer) classBuffer.current = null;
    };
  }, [
    userId,
    bufferedClass,
    lesson,
    maxCursor,
    startCursor,
    endCursor,
    totalSteps,
    update,
    releaseAudio,
    invalidatePlayback,
    pendingKey,
    recordId,
  ]);
  useEffect(() => {
    if (!userId) return;
    const saved = (event: Event) => {
      const { uid, id, data } = (event as CustomEvent).detail;
      if (uid === userId && id === recordId && typeof data?.revision === "number") {
        revision.current = Math.max(revision.current, data.revision);
        setSaveStatus("Account ထဲ သိမ်းပြီးပါပြီ။");
      }
    };
    window.addEventListener("academy-classroom-saved", saved);
    return () => window.removeEventListener("academy-classroom-saved", saved);
  }, [userId, recordId]);
  const complete = useCallback(
    (cursor: number) => {
      if (cursor === maxCursor) setPassCompleted(true);
      const p = current.current;
      const completed = [...new Set([...p.completed, cursor])].sort((a, b) => a - b);
      const next = { ...p, completed, cursor: Math.min(maxCursor, cursor + 1), offset: 0 };
      if (waitForBoardAudio && !manualRef.current && next.cursor !== cursor) {
        // Progress advances at audio end. The board follows the next recording when it plays.
        setHeldBoardCursor((held) => held ?? cursor);
      }
      update(next);
      persist(next);
      return next;
    },
    [maxCursor, update, persist, waitForBoardAudio],
  );
  const playAt = useCallback(
    async (cursor: number, offset: number) => {
      if (!userId || !published || !ready || stale.current || loadingRef.current) return;
      const token = ++generation.current;
      controller.current?.abort();
      const abort = new AbortController();
      controller.current = abort;
      releaseAudio();
      loadingRef.current = true;
      setLoading(true);
      setError("");
      setNotice("");
      try {
        let blob: Blob | null;
        const buffer = !navigator.onLine && classroomBoardVersion(lesson).boardVersion ? null : classBuffer.current;
        if (buffer) {
          if (!buffer.canPlay(cursor)) setPreparing(true);
          await buffer.prepare(
            abort.signal,
            (count, total) => {
              if (active.current && classBuffer.current === buffer)
                setPreparation({ ready: count, total });
            },
            cursor,
          );
          if (token !== generation.current || !active.current) return;
          blob = await buffer.playback(cursor);
        } else {
          blob = await loadAudio(lesson, userId, cursor, abort.signal);
        }
        if (token !== generation.current || !active.current) return;
        setPreparing(false);
        // An intentionally removed clip still occupies its authored progress position.
        if (!blob) {
          if (reviewSnapshot.current) { setError("Approved recording unavailable for review."); return; }
          const next = complete(cursor);
          setPlaying(false);
          loadingRef.current = false;
          if (!manualRef.current && cursor < maxCursor) queueMicrotask(() => {
            if (token === generation.current && active.current) void playRef.current(next.cursor, 0);
          });
          return;
        }
        objectUrl.current = URL.createObjectURL(blob);
        const a = new Audio(objectUrl.current);
        audio.current = a;
        mediaCursor.current = cursor;
        a.volume = volumeRef.current;
        a.defaultPlaybackRate = rateRef.current;
        a.playbackRate = rateRef.current;
        let initialMetadataApplied = false;
        const applyMetadata = () => {
          if (audio.current !== a) return;
          if (!initialMetadataApplied && Number.isFinite(a.duration) && a.duration > 0) {
            initialMetadataApplied = true;
            a.currentTime = Math.min(offset, Math.max(0, a.duration - 0.05));
          }
          syncMediaTime(a, cursor);
        };
        a.onloadedmetadata = applyMetadata;
        // Cached metadata can already be available before handlers are attached.
        if (a.readyState >= 1) applyMetadata();
        a.onprogress = () => syncMediaTime(a, cursor);
        a.ondurationchange = applyMetadata;
        let started = false;
        const syncClock = () => {
          if (audio.current !== a) return;
          current.current = { ...current.current, offset: a.currentTime };
          syncMediaTime(a, cursor);
          if (started && lesson.readingBoards?.[cursor]) setBoardClock({ cursor, seconds: a.currentTime });
        };
        a.ontimeupdate = syncClock;
        a.onseeked = syncClock;
        if (lesson.readingBoards?.[cursor]) a.onplaying = () => { started = true; };
        a.onended = () => {
          if (token !== generation.current) return;
          if (reviewSnapshot.current) { syncMediaTime(a,cursor); setPlaying(false); loadingRef.current=false; return; }
          if (teacherDialogueRef.current && endsCard(cursor)) {
            setWaitingAt(cursor);
            setPlaying(false);
            loadingRef.current = false;
            return;
          }
          const next = complete(cursor);
          setPlaying(false);
          loadingRef.current = false;
          if (!manualRef.current && cursor < maxCursor) void playRef.current(next.cursor, 0);
        };
        a.onerror = () => {
          if (token === generation.current) {
            setPlaying(false);
            setError("အသံဖွင့်မရပါ။ Repeat သို့မဟုတ် Manual Mode ကို သုံးပါ။");
          }
        };
        await a.play();
        if (token === generation.current) {
          started = true;
          syncMediaTime(a, cursor);
          if (lesson.readingBoards?.[cursor]) setBoardClock({ cursor, seconds: a.currentTime });
          setHeldBoardCursor(null);
          setPlaying(true);
        } else if (!waitForBoardAudio || a !== audio.current) {
          a.pause();
        }
      } catch (err) {
        if (token === generation.current && active.current && !abort.signal.aborted) {
          setPlaying(false);
          if (isClassroomCancellation(err)) {
            setNotice(CLASSROOM_PAUSED_NOTICE);
            return;
          }
          setError(
            typeof err === "object" &&
              err !== null &&
              "name" in err &&
              err.name === "NotAllowedError"
              ? "အသံအဆင်သင့်ပါပြီ။ ပြန်ဆက်သင်မယ် ခလုတ်ကို နှိပ်ပါ။"
              : err instanceof Error
                ? err.message
                : "အသံချိတ်ဆက်မရပါ။ ပြန်စမ်းပါ။",
          );
          setPlaying(false);
        }
      } finally {
        if (token === generation.current) {
          loadingRef.current = false;
          setLoading(false);
          setPreparing(false);
        }
      }
    },
    [
      userId,
      published,
      endsCard,
      ready,
      lesson,
      maxCursor,
      releaseAudio,
      complete,
      waitForBoardAudio,
      syncMediaTime,
    ],
  );
  playRef.current = playAt;
  const resume = () => {
    if (stale.current) return;
    classBuffer.current?.retryPreparation(current.current.cursor);
    setNotice("");
    setError("");
    if (audio.current && !audio.current.ended && !loadingRef.current) {
      // Rebind ended token after pause invalidated any pending work.
      const cursor = current.current.cursor;
      const token = generation.current;
      audio.current.onended = () => {
        if (generation.current !== token || !active.current) return;
        if (reviewSnapshot.current && audio.current) { syncMediaTime(audio.current,cursor); setPlaying(false); return; }
        if (teacherDialogueRef.current && endsCard(cursor)) {
          setWaitingAt(cursor);
          setPlaying(false);
          return;
        }
        const next = complete(cursor);
        setPlaying(false);
        if (!manualRef.current && cursor < maxCursor) void playRef.current(next.cursor, 0);
      };
      void audio.current
        .play()
        .then(() => {
          if (generation.current === token && active.current) {
            if (lesson.readingBoards?.[cursor] && audio.current) {
              setBoardClock({ cursor, seconds: audio.current.currentTime });
            }
            setHeldBoardCursor(null);
            setPlaying(true);
          }
        })
        .catch((err) => {
          if (generation.current !== token || !active.current) return;
          setPlaying(false);
          if (isClassroomCancellation(err)) setNotice(CLASSROOM_PAUSED_NOTICE);
          else setError("အသံဖွင့်ရန် ထပ်နှိပ်ပါ။");
        });
    } else void playAt(current.current.cursor, reviewSnapshot.current && audio.current?.ended ? 0 : current.current.offset);
  };
  const endDrawingReview = () => {
    const snapshot=reviewSnapshot.current;
    if(!snapshot)return;
    pause();
    releaseAudio();
    reviewSnapshot.current=null;
    setBoardClock(null);
    update(snapshot);
  };
  const previewDrawing = (cursor:number) => {
    if (!admin || !userId || !published || !ready || stale.current || current.current.cursor!==cursor) return false;
    pause();
    if(!reviewSnapshot.current) reviewSnapshot.current={...current.current,completed:[...current.current.completed]};
    releaseAudio();
    setWaitingAt(null);
    setBoardClock(null);
    update({...current.current,offset:0});
    void playAt(cursor,0);
    return true;
  };
  const move = (delta: number, markRead = false) => {
    endDrawingReview();
    setWaitingAt(null);
    setHeldBoardCursor(null);
    setBoardClock(null);
    pause();
    releaseAudio();
    if (markRead) complete(current.current.cursor);
    else {
      const next = {
        ...current.current,
        cursor: Math.max(startCursor, Math.min(maxCursor, current.current.cursor + delta)),
        offset: 0,
      };
      update(next);
      persist(next);
    }
  };
  const bookmark = () => {
    pause();
    persist(current.current);
  };
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => persist(current.current), 10000);
    return () => clearInterval(timer);
  }, [playing, persist]);
  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === "hidden") {
        pause();
        persist(current.current);
      }
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [pause, persist]);
  return {
    progress,
    mediaTime,
    approvedDurationAt: (cursor:number) => lesson.approvedAudioDurations?.[cursor] ?? 0,
    seekAudio,
    volume,
    setVolume,
    playbackRate,
    setPlaybackRate,
    boardCursor: heldBoardCursor ?? progress.cursor,
    boardSeconds: boardClock?.cursor === (heldBoardCursor ?? progress.cursor)
      ? boardClock.seconds
      : heldBoardCursor === null ? progress.offset : 0,
    waitingAt,
    passCompleted,
    continueTeaching: () => {
      if(reviewSnapshot.current)return;
      if (waitingAt === null) return;
      const cursor = waitingAt;
      setWaitingAt(null);
      releaseAudio();
      const next = complete(cursor);
      if (!manualRef.current && cursor < maxCursor) void playAt(next.cursor, 0);
    },
    restart: () => {
      endDrawingReview();
      setPassCompleted(false);
      setHeldBoardCursor(null);
      setBoardClock(null);
      pause();
      releaseAudio();
      setWaitingAt(null);
      update({ ...current.current, cursor: startCursor, offset: 0 });
      void playAt(startCursor, 0);
    },
    flushProgress: async (requireCloud = false) => {
      await saveQueue.current;
      if (!userId || !requireCloud) return;
      if (!navigator.onLine) throw Error("Your progress is on this device. Connect to finish the assigned class.");
      const pending = await pendingClassroom(userId, recordId);
      if (pending) await uploadClassroomProgress(userId, pending);
    },
    playing,
    loading,
    preparing,
    preparation,
    manual,
    error,
    notice,
    saveStatus,
    ready,
    published,
    admin,
    contentHash,
    approvedNarration,
    approvedSupport,
    pause: bookmark,
    previewDrawing,
    endDrawingReview,
    resume,
    move,
    setError,
    setNotice,
    setPublished,
    repeat: () => {
      setWaitingAt(null);
      pause();
      releaseAudio();
      update({ ...current.current, offset: 0 });
      void playAt(current.current.cursor, 0);
    },
    toggleManual: () => {
      bookmark();
      setHeldBoardCursor(null);
      setManual((v) => !v);
    },
  };
}
