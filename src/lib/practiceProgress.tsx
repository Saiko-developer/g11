import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/components/AuthGate";
import { supabase } from "@/integrations/supabase/client";

type Attempt = { answer: string; correct: boolean };
type Entry = Attempt & { updated_at: string; pending: boolean };
type Entries = Record<string, Entry>;
type Ctx = { attempts: Record<string, Attempt>; save: (key: string, answer: string, correct: boolean) => void };
const PracticeProgressContext = createContext<Ctx | null>(null);
const PREFIX = "saya-exercise-progress-v2:";
function read(key: string): Entries {
  if (!key) return {};
  try { return JSON.parse(localStorage.getItem(key) ?? "{}") as Entries; } catch { return {}; }
}
function write(key: string, entries: Entries) {
  if (!key) return;
  localStorage.setItem(key, JSON.stringify(entries));
}

export function PracticeProgressProvider({ unit, skill, children }: { unit: number; skill: string; children: ReactNode }) {
  const { session } = useAuth();
  const uid = session?.user.id;
  const storageKey = uid ? PREFIX + uid + ":" + unit + ":" + skill : "";
  return <AccountProgress key={storageKey} uid={uid} storageKey={storageKey} unit={unit} skill={skill}>{children}</AccountProgress>;
}

function AccountProgress({ uid, storageKey, unit, skill, children }: { uid?: string; storageKey: string; unit: number; skill: string; children: ReactNode }) {
  const [entries, setEntries] = useState<Entries>(() => read(storageKey));
  const current = useRef(entries);
  const active = useRef(true);
  const queue = useRef(Promise.resolve());
  const commit = useCallback((next: Entries) => {
    current.current = next;
    if (active.current) setEntries(next);
    try { write(storageKey, next); } catch { /* Retain in memory if storage is unavailable. */ }
  }, [storageKey]);

  const sync = useCallback(() => {
    if (!uid || !navigator.onLine) return;
    queue.current = queue.current.then(async () => {
      if (!active.current || !navigator.onLine) return;
      const { data: auth } = await supabase.auth.getSession();
      if (!active.current || auth.session?.user.id !== uid) return;
      const remote = await supabase.from("practice_attempts").select("question_key,answer,correct,updated_at").eq("user_id",uid).eq("unit",unit).eq("skill",skill);
      if (!active.current || remote.error || !remote.data) return;
      const rows = new Map(remote.data.map(row => [row.question_key,row]));
      const merged = {...current.current};
      for (const row of remote.data) {
        const local = merged[row.question_key];
        const timestamp = row.updated_at ?? "";
        if (!local || Date.parse(timestamp) >= Date.parse(local.updated_at)) {
          merged[row.question_key] = {answer:row.answer,correct:row.correct,updated_at:timestamp,pending:false};
        }
      }
      commit(merged);
      for (const [question_key, entry] of Object.entries(merged)) {
        if (!active.current || !navigator.onLine || !entry.pending || current.current[question_key] !== entry) continue;
        // Update only the exact remote revision observed; never overwrite a concurrent newer attempt.
        const existing = rows.get(question_key);
        const payload = {answer:entry.answer,correct:entry.correct,updated_at:entry.updated_at};
        const identity = {user_id:uid,unit,skill,question_key};
        const result = existing
          ? await supabase.from("practice_attempts").update(payload).eq("user_id",uid).eq("unit",unit).eq("skill",skill).eq("question_key",question_key).eq("updated_at",existing.updated_at).select("question_key")
          : await supabase.from("practice_attempts").insert({...identity,...payload}).select("question_key");
        if (!active.current) return;
        if (!result.error && result.data?.length && current.current[question_key] === entry) commit({...current.current,[question_key]:{...entry,pending:false}});
      }
    }).catch(() => { /* Pending attempts remain available for reconnect/reopen. */ });
  }, [uid,unit,skill,commit]);

  useEffect(() => {
    active.current=true;
    const cached=read(storageKey);
    commit(cached);
    sync();
    window.addEventListener("online",sync);
    return () => {active.current=false;window.removeEventListener("online",sync);};
  }, [storageKey,commit,sync]);

  const save = useCallback((key: string, answer: string, correct: boolean) => {
    const questionKey=key.slice(0,500);
    commit({...current.current,[questionKey]:{answer,correct,updated_at:new Date().toISOString(),pending:!!uid}});
    sync();
  }, [uid,commit,sync]);

  // The existing exercise UI uses full question keys; normalize lookup consistently with the database.
  const attempts = new Proxy(entries as Record<string,Attempt>, {get(target,key){return typeof key==="string"?target[key.slice(0,500)]:Reflect.get(target,key);}});
  return <PracticeProgressContext.Provider value={{attempts,save}}>{children}</PracticeProgressContext.Provider>;
}

export function usePracticeProgress() { return useContext(PracticeProgressContext); }
