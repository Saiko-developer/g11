import { IntelligentLessonDirector } from "./IntelligentLessonDirector";
import { Grade12ReadingTiming } from "./Grade12ReadingTiming";
import { IntelligentWhiteboard } from "./IntelligentWhiteboard";
import { prepareIntelligentStages } from "@/lib/classroom/intelligent-board";
import { validateFaithfulBoard } from "@/lib/classroom/script-faithful-board";
import type { ReadingTiming } from "@/lib/classroom/reading-cues";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { WHITEBOARD_BATCH_SIZE, whiteboardBatchPlan, boardSupportSchema, type Grade12BoardSupport } from "@/lib/classroom/grade12-board";
import type { Grade12Skill } from "@/data/grade12/syllabus";

type ModelAttempt = { modelId: string; outcome: "success" | "failed"; durationMs: number; statusCode?: number; reason: string };
function ModelAttempts({ attempts }: { attempts?: ModelAttempt[] }) {
  if (!attempts?.length) return null;
  return <div className="space-y-1 rounded-lg border p-3 text-xs" aria-label="AI model attempts"><p className="font-semibold">AI model attempts</p>{attempts.map((a,i)=><div key={i} className="flex flex-wrap gap-x-2"><strong>{a.modelId}</strong><span className={a.outcome==="failed"?"text-destructive":"text-primary"}>{a.outcome==="success"?"Response received":"Failed"}</span><span>{(a.durationMs/1000).toFixed(1)} s</span><span>{a.reason}</span></div>)}</div>;
}
type Clip = {
  id: string;
  order: number;
  text: string;
  narrationHash: string;
  support: Grade12BoardSupport | null;
  preparedDraft?: Grade12BoardSupport;
  generatedDraft?: Grade12BoardSupport;
  preparedDraftOutdated?: boolean;
  audioApproved: boolean;
  registered: boolean;
  readingTiming?: ReadingTiming;
};


type DiagnosticProvider="openrouter"|"kilo"|"groq"|"gemini";
type DiagnosticMode="text"|"json"|"full";
type DiagnosticResult={
  provider:DiagnosticProvider;mode:DiagnosticMode;modelId:string;ok:boolean;durationMs:number;reason:string;stages?:number;
  metrics:{actualModel?:string;inputTokens?:number;outputTokens?:number;reasoningTokens?:number;finishReason?:string;headersMs?:number;requestedOutputTokens?:number};
};
function WhiteboardProviderDiagnostics({url,clips,disabled}:{url:string;clips:Clip[];disabled:boolean}) {
  const [provider,setProvider]=useState<DiagnosticProvider>("openrouter");
  const [mode,setMode]=useState<DiagnosticMode>("text");
  const [clip,setClip]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [results,setResults]=useState<DiagnosticResult[]>([]);
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[url]);
  const eligible=clips.filter(item=>item.registered && item.text.length<=20000);
  const selected=eligible.some(item=>item.id===clip)?clip:eligible[0]?.id??"";
  async function run() {
    if(controller.current || disabled || (mode==="full"&&!selected)) return;
    const abort=new AbortController();
    controller.current=abort;setBusy(true);setError("");
    try {
      const response=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"diagnose-provider",provider,mode,...(mode==="full"?{clip:selected}:{})}),signal:abort.signal});
      const data=await response.json();
      if(!response.ok || !data.result) throw Error(data.error??"Diagnostic request failed");
      if(!abort.signal.aborted) setResults(current=>[data.result,...current].slice(0,24));
    }catch(failure){if(!abort.signal.aborted)setError(failure instanceof Error?failure.message:"Diagnostic failed");}
    finally{if(controller.current===abort){controller.current=null;setBusy(false);}}
  }
  return <details className="space-y-3 rounded-lg border p-3">
    <summary className="cursor-pointer font-medium">Whiteboard AI Provider Diagnostics (Admin)</summary>
    <p className="text-xs text-muted-foreground">Test one configured provider without fallback or saving a draft. Text checks basic SDK connectivity; JSON and full tests use the real structured request path. Full tests use the selected saved narration and may consume quota. Results remain in this page only.</p>
    <div className="flex flex-wrap gap-3">
      <label className="text-sm">Provider <select className="rounded border bg-background p-1" value={provider} disabled={busy} onChange={event=>setProvider(event.target.value as DiagnosticProvider)}>{(["openrouter","kilo","groq","gemini"] as const).map(item=><option key={item} value={item}>{item}</option>)}</select></label>
      <label className="text-sm">Test <select className="rounded border bg-background p-1" value={mode} disabled={busy} onChange={event=>setMode(event.target.value as DiagnosticMode)}><option value="text">Simple text</option><option value="json">Small JSON</option><option value="full">Full Whiteboard V3</option></select></label>
      {mode==="full"&&<label className="text-sm">Saved clip <select className="max-w-48 rounded border bg-background p-1" value={selected} disabled={busy} onChange={event=>setClip(event.target.value)}>{eligible.map(item=><option key={item.id} value={item.id}>Clip {item.order} · {item.text.slice(0,35)}</option>)}</select></label>}
    </div>
    <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy||disabled||(mode==="full"&&!selected)} onClick={()=>void run()}>{busy?"Testing…":"Run diagnostic"}</Button><Button type="button" variant="outline" disabled={!busy} onClick={()=>controller.current?.abort()}>Cancel</Button><Button type="button" variant="ghost" disabled={busy||!results.length} onClick={()=>setResults([])}>Clear results</Button></div>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    {results.map((item,i)=><div key={i} className="space-y-1 rounded border p-3 text-xs">
      <p className="font-semibold">{item.provider} · {item.mode} · <span className={item.ok?"text-emerald-600":"text-destructive"}>{item.ok?"PASS":"FAIL"}</span> · {(item.durationMs/1000).toFixed(2)} s</p>
      <p>Requested model: {item.modelId} · Actual: {item.metrics.actualModel??"Unavailable"}</p>
      <p>{item.reason} · Finish: {item.metrics.finishReason??"Unavailable"}</p>
      <p>Input: {item.metrics.inputTokens??"—"} · Output: {item.metrics.outputTokens??"—"} · Reasoning: {item.metrics.reasoningTokens??"—"} · Requested budget: {item.metrics.requestedOutputTokens??"—"}</p>
      <p>HTTP response headers: {item.metrics.headersMs===undefined?"Unavailable":(item.metrics.headersMs/1000).toFixed(2)+" s"} (not first-token latency){item.stages!==undefined?" · Stages: "+item.stages:""}</p>
    </div>)}
  </details>;
}

type SupportDraft = {
  narrationHash: string;
  support: Grade12BoardSupport;
  revision: number;
  approved?: boolean;
};

type BoardStatus = "approved" | "draft" | "missing";
const boardStatusLabels = { approved: "Whiteboard approved", draft: "Whiteboard draft ready", missing: "Whiteboard missing" } as const;
const boardStatusClasses = {
  approved: "border-emerald-600/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  draft: "border-amber-600/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  missing: "border-muted-foreground/30 bg-muted text-muted-foreground",
};
function whiteboardStatus(clip: Clip, candidate?: SupportDraft): BoardStatus {
  if (clip.support) return "approved";
  if (clip.generatedDraft || clip.preparedDraft || (candidate?.narrationHash === clip.narrationHash && !candidate.approved)) return "draft";
  return "missing";
}
export function Grade12SupportReview({
  unit,
  skill,
  requestedClips,
  splitRevision,
  onRequestFinished,
  draftOwner,
}: {
  unit: number;
  skill: Grade12Skill;
  requestedClips?: string[];
  splitRevision?: number;
  onRequestFinished?: (id: string) => void;
  draftOwner?: string;
}) {
  const [open, setOpen] = useState(false);
  const [directorOpen,setDirectorOpen]=useState(false);
  const [directorClips,setDirectorClips]=useState<Clip[]|null>(null);
  const [directorError,setDirectorError]=useState("");
  const [directorRefresh,setDirectorRefresh]=useState(0);
  const directorPilot=unit===1&&(skill==="reading"||skill==="grammar"||skill==="writing");
  const [statusFilter, setStatusFilter] = useState<BoardStatus | "all">("all");
  const [clips, setClips] = useState<Clip[] | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [drafts, setDrafts] = useState<Record<string, SupportDraft>>({});
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMessage, setBulkMessage] = useState("");
  const [attempts,setAttempts] = useState<ModelAttempt[]>([]);
  const [generationResult,setGenerationResult] = useState("");
  const [draftErrors, setDraftErrors] = useState<Record<string, string>>({});
  const [manualRequests, setManualRequests] = useState<string[]>([]);
  const [refresh, setRefresh] = useState(0);
  const unitOneReading = unit === 1 && skill === "reading";
  const [splitReading, setSplitReading] = useState(unitOneReading);
  const url = `/api/teaching-script?mode=board-support&unit=${unit}&skill=${skill}${splitReading ? "&layout=split" : ""}`;
  const manualTiming = unitOneReading && !splitReading;
  const pending = manualTiming
    ? []
    : [...(unitOneReading ? [] : (requestedClips ?? [])), ...manualRequests];
  const [paused, setPaused] = useState(false);
  const [batchMaximum, setBatchMaximum] = useState(WHITEBOARD_BATCH_SIZE);
  const nextClip = pending[0];
  const cacheKey = draftOwner ? `teaching-whiteboard-draft:${draftOwner}:${unit}:${skill}` : null;
  const [activeBatch, setActiveBatch] = useState<string[]>([]);
  const finishedRef = useRef(onRequestFinished);
  finishedRef.current = onRequestFinished;
  const [lastGeneratedClip, setLastGeneratedClip] = useState<string | null>(null);
  const [benchmarkSize, setBenchmarkSize] = useState(30);
  const [benchmarkBusy, setBenchmarkBusy] = useState(false);
  const benchmarkAbort = useRef<AbortController | null>(null);
  const [benchmarkResults, setBenchmarkResults] = useState<Record<number, {
    error?: string; requested?: number; valid?: number; durationMs?: number; attempts?: ModelAttempt[];
    limits?: { modelId: string; inputTokenLimit: number; outputTokenLimit: number } | null;
    metrics?: { modelId: string; durationMs: number; inputTokens: number | null; outputTokens: number | null; finishReason: string | null } | null;
  }>>({});
  useEffect(() => () => benchmarkAbort.current?.abort(), [url]);

  useEffect(() => {
    if (!activeBatch.length && nextClip && !paused && !benchmarkBusy && !bulkBusy) {
      const narration = new Map((clips ?? []).map(clip => [clip.id, clip.text]));
      setActiveBatch(whiteboardBatchPlan(pending.map(id => ({ id, text: narration.get(id) })), batchMaximum).ids);
    }
  }, [activeBatch, nextClip, paused, pending, clips, batchMaximum, benchmarkBusy, bulkBusy]);

  useEffect(() => {
    if (!cacheKey) return;
    try {
      const saved = sessionStorage.getItem(cacheKey);
      if (saved) setDrafts(JSON.parse(saved));
    } catch {
      // Drafts remain usable in memory if browser storage is unavailable.
    }
  }, [cacheKey]);

  useEffect(() => {
    if (!cacheKey) return;
    try {
      const unapproved = Object.entries(drafts).filter(([, draft]) => !draft.approved);
      if (unapproved.length)
        sessionStorage.setItem(cacheKey, JSON.stringify(Object.fromEntries(unapproved)));
      else if (clips) sessionStorage.removeItem(cacheKey);
    } catch {
      // Draft review can continue without browser storage.
    }
  }, [cacheKey, clips, drafts]);

  useEffect(() => {
    if (!activeBatch.length || manualTiming) return;
    const ids = activeBatch;
    const controller = new AbortController();
    let completedIds: string[] = [];
    setDraftErrors(current => ({ ...current, ...Object.fromEntries(ids.map(id => [id, ""])) }));
    void fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(ids.length === 1 ? { action: "generate", clip: ids[0] } : { action: "generate-batch", clips: ids }),
      signal: controller.signal,
    })
      .then(async response => {
        const data = await response.json();
        if (controller.signal.aborted) return;
        setAttempts(Array.isArray(data.attempts) ? data.attempts : []);
        const rows: { clip: string; narrationHash: string; support: unknown }[] = !response.ok ? (data.drafts ?? []) : ids.length === 1
          ? [{ clip: ids[0], narrationHash: data.narrationHash, support: data.support }] : data.drafts;
        if (!Array.isArray(rows) || (response.ok && rows.length !== ids.length) ||
            new Set(rows.map(row => row.clip)).size !== rows.length ||
            rows.some(row => !ids.includes(row.clip) || typeof row.narrationHash !== "string"))
          throw Error("Incomplete whiteboard batch.");
        const validated = rows.map(row => ({ ...row, support: boardSupportSchema.parse(row.support) }));
        completedIds = validated.map(row => row.clip);
        setGenerationResult(`${validated.length} validated drafts saved${response.ok ? "" : " · remaining clips paused"}`);
        if (splitReading && ids.length === 1 && completedIds.length) setLastGeneratedClip(ids[0]);
        setClips(current => current?.map(clip => { const row = validated.find(item => item.clip === clip.id && item.narrationHash === clip.narrationHash); return row ? { ...clip, generatedDraft: row.support } : clip; }) ?? null);
        setDrafts(current => ({ ...current, ...Object.fromEntries(validated.map(row => [
          row.clip, { narrationHash: row.narrationHash, support: row.support, revision: (current[row.clip]?.revision ?? Date.now()) + 1 },
        ])) }));
        if (!response.ok) throw Error(data.error ?? "Could not draft remaining support.");
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        setPaused(true);
        setError(error instanceof Error ? error.message : "Could not draft support.");
        setDraftErrors(current => ({ ...current, ...Object.fromEntries(ids.filter(id => !completedIds.includes(id)).map(id => [id, error instanceof Error ? error.message : "Could not draft support."])) }));
        // Keep failed clips queued for explicit resume; never burn the remaining quota.
      })
      .finally(() => {
        if (controller.signal.aborted) return;
        if (completedIds.length) {
          completedIds.forEach(id => finishedRef.current?.(id));
          setManualRequests(current => current.filter(clip => !completedIds.includes(clip)));
          setRefresh(current => current + 1);
        }
        setActiveBatch([]);
      });
    return () => controller.abort();
  }, [activeBatch, manualTiming, splitReading, url]);

  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    void fetch(url, { signal: abort.signal, cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const { clips } = (await r.json()) as { clips: Clip[] };
        if (!abort.signal.aborted) {
          setClips(clips);
          setDrafts(current => {
            const next = { ...current };
            for (const clip of clips) {
              if (clip.support && next[clip.id]?.approved) continue;
              if (clip.generatedDraft && (!next[clip.id] || next[clip.id].narrationHash !== clip.narrationHash))
                next[clip.id] = { narrationHash: clip.narrationHash, support: boardSupportSchema.parse(clip.generatedDraft), revision: Date.now() };
            }
            return next;
          });
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) setError("Could not load support notes.");
      });
    return () => abort.abort();
  }, [open, url, revision, refresh, splitRevision]);
  useEffect(()=>{
    if(!directorOpen||!directorPilot)return;
    const abort=new AbortController();
    setDirectorClips(null);setDirectorError("");
    const timer=setTimeout(()=>{abort.abort();setDirectorError("Recording list timed out. Please retry.");},30000);
    void fetch(`/api/teaching-script?mode=lesson-director&unit=1&skill=${skill}&layout=${splitReading?"split":"original"}`,{signal:abort.signal,cache:"no-store"})
      .then(async r=>{if(!r.ok)throw Error();const data=await r.json();if(!Array.isArray(data.clips))throw Error();if(!abort.signal.aborted)setDirectorClips(data.clips);})
      .catch(()=>{if(!abort.signal.aborted)setDirectorError("Could not load approved recordings.");})
      .finally(()=>clearTimeout(timer));
    return()=>{clearTimeout(timer);abort.abort();};
  },[directorOpen,directorPilot,skill,splitReading,splitRevision,directorRefresh]);
  const statusCounts = { approved: 0, draft: 0, missing: 0 };
  for (const clip of clips ?? []) statusCounts[whiteboardStatus(clip, drafts[clip.id])]++;
  const visibleClips = (clips ?? []).filter(clip => manualTiming || statusFilter === "all" || whiteboardStatus(clip, drafts[clip.id]) === statusFilter);
  const missing = (clips ?? []).filter(clip => clip.registered && !clip.support && !clip.preparedDraft && !clip.generatedDraft && drafts[clip.id]?.narrationHash !== clip.narrationHash);
  const approvable = (clips ?? []).flatMap(clip => {
    const draft = drafts[clip.id];
    const support = draft?.narrationHash === clip.narrationHash && !draft.approved ? draft.support : clip.generatedDraft;
    return clip.registered && !clip.support && !draft?.approved && support
      ? [{ clip: clip.id, narrationHash: clip.narrationHash, support }] : [];
  });
  async function approveGenerated() {
    if (bulkBusy || benchmarkBusy || activeBatch.length || !approvable.length) return;
    setPaused(pending.length > 0);
    if (!window.confirm(`Approve all ${approvable.length} generated whiteboards for this section? This approves the saved generated drafts, not unsaved edits inside individual cards.`)) return;
    setBulkBusy(true);
    setBulkMessage("");
    let count = 0;
    try {
      for (let offset = 0; offset < approvable.length; offset += 100) {
        const batch = approvable.slice(offset, offset + 100);
        const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "approve-generated-batch", drafts: batch }) });
        const data = await response.json();
        if (!response.ok) throw Error(data.error ?? "Could not approve generated drafts.");
        count += batch.length;
        setDrafts(current => ({ ...current, ...Object.fromEntries(batch.map(draft => [draft.clip, {
          ...draft, revision: (current[draft.clip]?.revision ?? Date.now()) + 1, approved: true,
        }])) }));
        setClips(current => current?.map(clip => {
          const approved = batch.find(draft => draft.clip === clip.id);
          return approved ? { ...clip, support: approved.support, generatedDraft: undefined } : clip;
        }) ?? null);
      }
      setBulkMessage(`${count} generated whiteboards approved.`);
    } catch (error) {
      setBulkMessage(`${count} approved. ${error instanceof Error ? error.message : "Approval failed."}`);
    } finally {
      setBulkBusy(false);
      setRefresh(current => current + 1);
    }
  }
  async function runBenchmark() {
    if (benchmarkAbort.current || benchmarkBusy || bulkBusy || pending.length || activeBatch.length || missing.length < benchmarkSize) return;
    const ids = missing.slice(0, benchmarkSize).map(clip => clip.id);
    const controller = new AbortController();
    benchmarkAbort.current = controller;
    setBenchmarkBusy(true);
    const started = Date.now();
    try {
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "benchmark-batch", clips: ids }), signal: controller.signal });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) {
        setBenchmarkResults(current => ({ ...current, [benchmarkSize]: { ...data, error: data.error ?? "Benchmark failed." } }));
        return;
      }
      const rows = data.drafts as { clip: string; narrationHash: string; support: unknown }[];
      if (!Array.isArray(rows) || rows.length !== ids.length || new Set(rows.map(row => row.clip)).size !== ids.length ||
        rows.some(row => !ids.includes(row.clip) || typeof row.narrationHash !== "string")) throw Error("Invalid benchmark output");
      const validated = rows.map(row => ({ ...row, support: boardSupportSchema.parse(row.support) }));
      setDrafts(current => ({ ...current, ...Object.fromEntries(validated.map(row => [row.clip, {
        narrationHash: row.narrationHash, support: row.support, revision: (current[row.clip]?.revision ?? Date.now()) + 1,
      }])) }));
      setBenchmarkResults(current => ({ ...current, [benchmarkSize]: { requested: data.requested, valid: data.valid, durationMs: data.durationMs, limits: data.limits, metrics: data.metrics, attempts: data.attempts } }));
    } catch (error) {
      if (!controller.signal.aborted) setBenchmarkResults(current => ({ ...current, [benchmarkSize]: { error: "Benchmark response failed or timed out.", requested: ids.length, valid: 0, durationMs: Date.now() - started } }));
    } finally {
      if (benchmarkAbort.current === controller) {
        benchmarkAbort.current = null;
        setBenchmarkBusy(false);
      }
    }
  }
  return (
    <>
    {directorPilot&&<details className="space-y-3 rounded-xl border p-4" onToggle={e=>{if(e.target===e.currentTarget)setDirectorOpen(e.currentTarget.open);}}>
      <summary className="cursor-pointer font-semibold">Intelligent Lesson Director</summary>
      {directorOpen&&<>
        {unitOneReading&&<Button type="button" variant="outline" size="sm" onClick={()=>{setDirectorClips(null);setSplitReading(v=>!v);}}>{splitReading?"Director: view original recordings":"Director: view split recordings"}</Button>}
        {directorClips?<IntelligentLessonDirector key={url} skill={skill} clips={directorClips} owner={draftOwner}/>:<p role="status">{directorError||"Loading approved recordings…"}</p>}
        {directorError&&<Button type="button" variant="outline" onClick={()=>setDirectorRefresh(v=>v+1)}>Retry recording list</Button>}
      </>}
    </details>}
    <details
      className="space-y-3 rounded-xl border p-4"
      onToggle={(e) => {if(e.target===e.currentTarget)setOpen(e.currentTarget.open);}}
    >
      <summary className="cursor-pointer font-semibold">
        Review whiteboard support{paused ? " · Generation paused" : pending.length > 0 ? " · Preparing draft" : ""}
      </summary>
      {open && (
        <>
          <p className="text-sm text-muted-foreground">
            {manualTiming
              ? "Play the approved MP3 and mark when each narration anchor begins. Save a draft to continue later. Approved timings take effect when the section meets the existing publishing requirements."
              : "Review notes against the saved narration. Once every clip has reviewed notes and approved audio for the same script, the section can open to students."}
          </p>
          <Button
            variant="outline"
            onClick={() => {
              setError("");
              setRevision((n) => n + 1);
            }}
          >
            Reload saved narration
          </Button>
          {unitOneReading && (
            <Button
              variant="outline"
              className="ml-2"
              disabled={bulkBusy || benchmarkBusy}
              onClick={() => {
                setClips(null);
                setStatusFilter("all");
                setError("");
                setManualRequests([]);
                setActiveBatch([]);
                setPaused(false);
                setBatchMaximum(WHITEBOARD_BATCH_SIZE);
                setLastGeneratedClip(null);
                setSplitReading(!splitReading);
              }}
            >
              {splitReading ? "View original clip timings" : "Review split clips"}
            </Button>
          )}
          {!manualTiming && <div className="flex flex-wrap items-center gap-2">
            <Button type="button" disabled={bulkBusy || benchmarkBusy || !missing.length || activeBatch.length > 0 || pending.length > 0} onClick={() => { setError(""); setPaused(false); setManualRequests(missing.map(clip => clip.id)); }}>
              Generate all missing whiteboards ({missing.length})
            </Button>
            <label className="text-xs text-muted-foreground">Maximum batch <select className="ml-1 rounded border bg-background p-1" value={batchMaximum} disabled={activeBatch.length > 0} onChange={event => setBatchMaximum(Number(event.target.value))}>{[5, 10, 20, WHITEBOARD_BATCH_SIZE].map(size => <option key={size} value={size}>{size}</option>)}</select></label>
            <span className="text-xs text-muted-foreground">Smart batch: up to {batchMaximum} clips per request, adjusted for narration length. Review each draft before approval.</span>
            {activeBatch.length > 0 && <span role="status" className="text-xs">Generating {activeBatch.length} clips in this request · {new Set(pending).size} queued</span>}
            {paused && <Button type="button" variant="outline" disabled={bulkBusy || benchmarkBusy || activeBatch.length > 0} onClick={() => { setError(""); setPaused(false); }}>Resume generation</Button>}
            {!paused && pending.length > 0 && <Button type="button" variant="outline" onClick={() => setPaused(true)}>Pause after current batch</Button>}
          </div>}
          {!manualTiming && <><ModelAttempts attempts={attempts} />{generationResult && <p role="status" className="text-sm">{generationResult}</p>}</>}
          {!manualTiming && <div className="flex flex-wrap items-center gap-2">
            <Button type="button" disabled={bulkBusy || benchmarkBusy || activeBatch.length > 0 || !approvable.length} onClick={() => void approveGenerated()}>
              {bulkBusy ? "Approving…" : `Approve all generated whiteboards (${approvable.length})`}
            </Button>
            <span className="text-xs text-muted-foreground">Review and approve saved drafts between batches or while paused. Approval pauses the remaining queue; resume when ready. No drafts means there is nothing to approve.</span>
            {bulkMessage && <p role="status" className="text-sm">{bulkMessage}</p>}
          </div>}
          {!manualTiming && <WhiteboardProviderDiagnostics key={url} url={url} clips={clips??[]} disabled={bulkBusy||benchmarkBusy||activeBatch.length>0||pending.length>0} />}
          {!manualTiming && <details className="space-y-2 rounded-lg border p-3">
            <summary className="cursor-pointer font-medium">Whiteboard Batch Capacity Test (Admin)</summary>
            <p className="text-xs text-muted-foreground">Uses the configured direct Gemini model first, then Flash Lite and Flash 3.8 if rate limited or unavailable. Each model is attempted at most once per test. Uses missing saved clips only; successful drafts enter normal review. No automatic approval. Normal maximum remains 30. A test may consume quota even if it fails.</p>
            <label className="text-sm">Test size <select className="rounded border bg-background p-1" value={benchmarkSize} disabled={benchmarkBusy} onChange={event => setBenchmarkSize(Number(event.target.value))}>
              {[30, 40, 50, 75, 100].map(size => <option key={size} value={size}>{size}</option>)}
            </select></label>
            <Button type="button" disabled={bulkBusy || benchmarkBusy || pending.length > 0 || activeBatch.length > 0 || missing.length < benchmarkSize} onClick={() => void runBenchmark()}>
              {benchmarkBusy ? "Testing…" : "Run one capacity test"}
            </Button>
            <p className="text-xs">{missing.length} eligible missing clips. Each test needs the exact selected number.</p>
            {Object.entries(benchmarkResults).map(([size, result]) => <div key={size} className="rounded border p-2 text-sm">
              <strong>{size} clips: {result.error ? "Failed" : "Valid JSON — review teaching quality"}</strong>
              {result.error && <p role="alert">{result.error}</p>}
              <ModelAttempts attempts={result.attempts} />
              <p>Valid: {result.valid ?? 0}/{result.requested ?? size} · {result.durationMs == null ? "—" : (result.durationMs / 1000).toFixed(1) + " s"}</p>
              {result.limits && <p>Model: {result.limits.modelId} · Input limit: {result.limits.inputTokenLimit} · Output limit: {result.limits.outputTokenLimit}</p>}
              {result.metrics && <p>Used model: {result.metrics.modelId} · Input tokens: {result.metrics.inputTokens ?? "Unavailable"} · Output tokens: {result.metrics.outputTokens ?? "Unavailable"} · Finish: {result.metrics.finishReason ?? "Unavailable"}</p>}
            </div>)}
          </details>}
          {error && <p role="alert">{error}</p>}
          {clips && !manualTiming && <div className="space-y-2 rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>Whiteboard approval progress</strong>
              <span className="text-sm">{statusCounts.approved} / {clips.length} approved</span>
            </div>
            <progress aria-label="Whiteboard approval progress" className="h-2 w-full accent-emerald-600" value={statusCounts.approved} max={Math.max(1, clips.length)} />
            <div className="flex flex-wrap gap-2" aria-label="Filter whiteboard status">
              {(["all", "approved", "draft", "missing"] as const).map(status => (
                <Button key={status} type="button" size="sm" variant={statusFilter === status ? "default" : "outline"}
                  aria-pressed={statusFilter === status} onClick={() => setStatusFilter(status)}>
                  {status === "all" ? `All (${clips.length})` : `${status === "approved" ? "Approved" : status === "draft" ? "Draft ready" : "Missing"} (${statusCounts[status]})`}
                </Button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Whiteboard approval is separate from audio approval. Filters only change this list, not generation or bulk approval scope.</p>
          </div>}
          {clips?.length === 0 && <p>Add your narration in Teaching Setup first.</p>}
          {clips && clips.length > 0 && visibleClips.length === 0 && <p className="text-sm text-muted-foreground">No clips match this filter.</p>}
          {visibleClips.map((clip) => {
            if (manualTiming && clip.readingTiming)
              return (
                <Grade12ReadingTiming
                  key={`${clip.id}:${clip.readingTiming.versionId}:${clip.readingTiming.cueVersion}:${revision}`}
                  timing={clip.readingTiming}
                  support={clip.support}
                  id={clip.id}
                  narrationHash={clip.narrationHash}
                  order={clip.order}
                  text={clip.text}
                  url={url}
                />
              );
            const candidate = manualTiming ? undefined : drafts[clip.id];
            const draft =
              candidate?.narrationHash === clip.narrationHash && !candidate.approved
                ? candidate
                : undefined;
            return (
              <div key={clip.id} className="space-y-2">
              <ReviewClip
                key={`${clip.id}:${clip.narrationHash}:${revision}:${candidate?.revision ?? 0}`}
                clip={clip}
                boardStatus={whiteboardStatus(clip, candidate)}
                allowGenerate={!manualTiming}
                openDraft={Boolean(draft && lastGeneratedClip === clip.id)}
                url={url}
                skill={skill}
                bilingualReading={skill === "reading" && (unit === 2 || unit === 3 || Boolean(clip.support?.currentSentence))}
                allowPreparedReplacement={unit === 3 && skill === "reading"}
                draft={draft?.support}
                draftError={draftErrors[clip.id]}
                preparing={bulkBusy || benchmarkBusy || (!paused && pending.includes(clip.id))}
                onApproved={(support) => {
                  setClips(current => current?.map(item => item.id === clip.id && item.narrationHash === clip.narrationHash ? { ...item, support, generatedDraft: undefined } : item) ?? null);
                  if (candidate)
                    setDrafts((current) => ({
                      ...current,
                      [clip.id]: { ...candidate, approved: true },
                    }));
                  setRefresh((current) => current + 1);
                }}
                onGenerate={() =>
                  setManualRequests((current) =>
                    current.includes(clip.id) ? current : [...current, clip.id],
                  )
                }
              />
              {!manualTiming && clip.readingTiming && <Grade12ReadingTiming key={`${clip.id}:${clip.readingTiming.versionId}:${clip.readingTiming.cueVersion}`} timing={clip.readingTiming} support={clip.support} id={clip.id} narrationHash={clip.narrationHash} order={clip.order} text={clip.text} url={url} />}
              </div>
            );
          })}
        </>
      )}
    </details>
    </>
  );
}

function ReviewClip({
  clip,
  boardStatus,
  allowGenerate,
  openDraft,
  url,
  skill,
  bilingualReading,
  allowPreparedReplacement,
  draft,
  draftError,
  preparing,
  onGenerate,
  onApproved,
}: {
  clip: Clip;
  boardStatus: BoardStatus;
  allowGenerate: boolean;
  openDraft: boolean;
  url: string;
  skill: Grade12Skill;
  bilingualReading: boolean;
  allowPreparedReplacement: boolean;
  draft?: Grade12BoardSupport;
  draftError?: string;
  preparing: boolean;
  onGenerate: () => void;
  onApproved: (support: Grade12BoardSupport) => void;
}) {
  const [selectedPrepared, setSelectedPrepared] = useState<Grade12BoardSupport | undefined>();
  const initial = selectedPrepared ?? draft ?? clip.support ?? clip.preparedDraft;
  const [title, setTitle] = useState(initial?.title ?? "");
  const [notes, setNotes] = useState(initial?.notes.join("\n") ?? "");
  const [stageJson,setStageJson]=useState(initial?.progressiveStages ? JSON.stringify(initial.progressiveStages,null,2) : "");
  const [focus, setFocus] = useState(initial?.focus.join("\n") ?? "");
  const [formulas, setFormulas] = useState(initial?.formulas.join("\n") ?? "");
  const [example, setExample] = useState(initial?.example ?? "");
  const [currentEnglish, setCurrentEnglish] = useState(initial?.currentSentence?.english ?? initial?.example ?? "");
  const [currentBurmese, setCurrentBurmese] = useState(initial?.currentSentence?.burmese ?? "");
  const [incorrect, setIncorrect] = useState(initial?.incorrect ?? "");
  const [check, setCheck] = useState(initial?.check ?? "");
  const [writingPhase, setWritingPhase] = useState(initial?.writingPhase?.toString() ?? "");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const lines = (value: string) =>
    value
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  function usePreparedWhiteboard() {
    const prepared = clip.preparedDraft;
    if (!prepared) return;
    setSelectedPrepared(prepared);
    setTitle(prepared.title);
    setNotes(prepared.notes.join("\n"));
    setStageJson(prepared.progressiveStages ? JSON.stringify(prepared.progressiveStages,null,2) : "");
    setFocus(prepared.focus.join("\n"));
    setFormulas(prepared.formulas.join("\n"));
    setExample(prepared.example ?? "");
    setCurrentEnglish(prepared.currentSentence?.english ?? prepared.example ?? "");
    setCurrentBurmese(prepared.currentSentence?.burmese ?? "");
    setIncorrect(prepared.incorrect ?? "");
    setCheck(prepared.check ?? "");
    setWritingPhase(prepared.writingPhase?.toString() ?? "");
    setMessage("Prepared whiteboard loaded. Review and approve to replace the saved support.");
  }
  function readEditor() {
    const keepLegacyExample = bilingualReading && !currentBurmese.trim() && currentEnglish === initial?.example;
    const currentSentence =
      bilingualReading && !keepLegacyExample && (currentEnglish.trim() || currentBurmese.trim())
        ? { english: currentEnglish, burmese: currentBurmese }
        : undefined;
    let progressiveStages: unknown;
    try { progressiveStages=stageJson.trim()?JSON.parse(stageJson):undefined; } catch { return null; }
    return boardSupportSchema.safeParse({
      progressiveStages,
      ...(initial?.scriptFaithful && { scriptFaithful: true }),
      title,
      notes: lines(notes),
      focus: lines(focus),
      formulas: lines(formulas),
      example: !bilingualReading || keepLegacyExample ? example : undefined,
      currentSentence,
      incorrect: incorrect || undefined,
      check: check || undefined,
      ...(writingPhase && { writingPhase: Number(writingPhase) }),
      ...(initial?.guidanceOnly && { guidanceOnly: true }),
      ...(example === initial?.example && { parts: initial?.parts }),
    });
  }
  const edited = readEditor();
  const freeStages = allowGenerate && clip.support && !clip.readingTiming && !stageJson.trim() ? prepareIntelligentStages(clip.text) : undefined;
  async function approve() {
    const support = readEditor();
    if (!support) { setMessage("Invalid stage JSON. Fix it before approval."); return; }
    if (!support.success) {
      setMessage(support.error.issues.some((issue) => issue.path[0] === "currentSentence")
        ? "Enter the current sentence in both English and Burmese. Each field allows up to 1,000 characters."
        : "Enter a title and one to six concise notes. Check the field lengths.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clip: clip.id,
          narrationHash: clip.narrationHash,
          support: support.data,
        }),
      });
      if (!response.ok) throw Error((await response.json()).error);
      setMessage("Support approved for this narration.");
      onApproved(support.data);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not approve support.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="space-y-3 rounded-lg border p-3" open={openDraft || undefined}>
      <summary className="cursor-pointer">
        Clip {clip.order} · {initial?.title ?? "Support needed"}
        {" · "}
        {clip.audioApproved ? "Audio approved" : "Audio pending"}
        {" · "}
        <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-medium ${boardStatusClasses[boardStatus]}`}>{boardStatusLabels[boardStatus]}</span>
      </summary>
      <p className="max-h-48 overflow-auto whitespace-pre-wrap rounded border p-3 text-sm">
        {clip.text}
      </p>
      {boardStatus === "approved" && <p className="text-sm font-medium text-emerald-700 dark:text-emerald-300">Whiteboard approved for this narration. Changes require saving again.</p>}
      {draft && !selectedPrepared && <p className="text-sm text-muted-foreground">AI draft ready for review.{clip.support ? " The previous approved whiteboard remains active until you approve changes." : ""}</p>}
      {clip.support && <details className="space-y-3 rounded border p-3">
        <summary className="cursor-pointer font-medium">Preview upgraded approved whiteboard</summary>
        <p className="text-xs text-muted-foreground">Uses the exact saved narration and existing approved audio timings. No regeneration or new approval required for this display upgrade.</p>
        <FaithfulDraftPreview support={clip.support} text={clip.text} onlyApproved={true} timing={clip.readingTiming} />
      </details>}
      {clip.preparedDraft && allowPreparedReplacement && (
        <Button
          type="button"
          variant="outline"
          disabled={!clip.registered || busy || preparing}
          onClick={usePreparedWhiteboard}
        >
          Use Prepared Whiteboard
        </Button>
      )}
      {selectedPrepared && (
        <p className="text-sm text-muted-foreground">
          Prepared whiteboard selected. The approved support stays unchanged until you approve.
        </p>
      )}
      {!draft && !clip.support && clip.preparedDraft && (
        <p className="text-sm text-muted-foreground">Prepared draft ready for review.</p>
      )}
      {!draft && clip.preparedDraftOutdated && (
        <p className="text-sm text-muted-foreground">
          This narration has changed. Review the current script before writing or generating new notes.
        </p>
      )}
      {draftError && <p role="alert">{draftError}</p>}
      {!allowGenerate && (
        <p className="text-sm text-muted-foreground">
          Timed cues are available for the matching approved recordings in the Unit 1 archive. You
          can still review static support for this clip.
        </p>
      )}
      {allowGenerate && (
        <Button
          type="button"
          variant="outline"
          disabled={!clip.registered || busy || preparing}
          onClick={onGenerate}
        >
          {preparing
            ? "Preparing whiteboard draft…"
            : draft || draftError || clip.support
              ? "Regenerate whiteboard draft"
              : "Generate whiteboard draft"}
        </Button>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        {(
          [
            ["Title", title, setTitle],
            ["Notes, one per line", notes, setNotes],
            ["Highlights, one per line", focus, setFocus],
            ["Formulas, one per line", formulas, setFormulas],
            ...(bilingualReading ? [
              ["Current sentence (English)", currentEnglish, setCurrentEnglish],
              ["Current sentence (Burmese)", currentBurmese, setCurrentBurmese],
            ] as const : [["Example", example, setExample]] as const),
            ["Incorrect example", incorrect, setIncorrect],
            ["Understanding check", check, setCheck],
          ] as const
        ).map(([label, value, set]) => (
          <label key={label} className="text-sm">
            {label}
            <textarea
              className="block w-full rounded border bg-background p-2"
              value={value}
              onChange={(event) => {
                set(event.target.value);
                setMessage("");
              }}
            />
          </label>
        ))}
      </div>
      {freeStages && <Button type="button" variant="outline" disabled={busy || preparing} onClick={() => {
        setStageJson(JSON.stringify(freeStages,null,2));
        setMessage("Exact-script stages prepared. Preview and approve only if correct, then review timing against the existing MP3.");
      }}>Prepare exact-script stages (no AI)</Button>}
      <details className="space-y-2 rounded border p-3"><summary className="cursor-pointer">Progressive teaching stages</summary><p className="text-xs text-muted-foreground">Review the stage notes and exact narration anchors. Approve content first, then mark audio timings using the separate timing review. Empty keeps the static board.</p><textarea aria-label="Progressive stage JSON" className="min-h-48 w-full rounded border bg-background p-2 font-mono text-xs" value={stageJson} onChange={event=>setStageJson(event.target.value)} /></details>
      {initial && !initial.scriptFaithful && edited?.success && (!clip.support || draft || stageJson !== (initial.progressiveStages ? JSON.stringify(initial.progressiveStages,null,2) : "")) && <FaithfulDraftPreview support={edited.data} text={clip.text} />}
      {initial?.scriptFaithful && (edited?.success && validateFaithfulBoard(edited.data, clip.text) ?
        <FaithfulDraftPreview support={edited.data} text={clip.text} /> :
        <p role="status" className="text-sm text-destructive">The draft must preserve the original sentence and quote the saved narration. Review the fields before approving.</p>)}
      {skill === "writing" && (
        <label className="block text-sm">
          Writing stage
          <select
            className="ml-2 rounded border bg-background p-2"
            value={writingPhase}
            onChange={(event) => setWritingPhase(event.target.value)}
          >
            <option value="">Choose a stage</option>
            <option value="0">Understand the task</option>
            <option value="1">Organise ideas</option>
            <option value="2">Choose grammar</option>
            <option value="3">Write and revise</option>
          </select>
        </label>
      )}
      {clip.support?.guidanceOnly && (
        <p className="text-sm text-muted-foreground">
          This narration directs students to self-study. Add a teaching clip before opening the
          classroom.
        </p>
      )}
      {!clip.registered && (
        <p className="text-sm text-muted-foreground">
          Choose Prepare Audio to register this clip for review.
        </p>
      )}
      <Button disabled={busy || !clip.registered || preparing} onClick={() => void approve()}>
        Approve support notes
      </Button>
      {message && <p role="status">{message}</p>}
    </details>
  );
}


function FaithfulDraftPreview({ support, text, onlyApproved, timing }: { support: Grade12BoardSupport; text: string; onlyApproved?: boolean; timing?: ReadingTiming }) {
  const [index, setIndex] = useState(0);
  const stages = onlyApproved && !timing?.approved ? [] : support.progressiveStages ?? [];
  const selected = Math.min(index, Math.max(0, stages.length - 1));
  const stage = stages[selected];
  return (
    <details className="space-y-3 rounded border p-3">
      <summary className="cursor-pointer font-medium">{onlyApproved ? "Preview current student view" : "Preview student whiteboard"}</summary>
      <IntelligentWhiteboard
        transcript={text} support={support}
        cue={stage ? { ...stage, id: "preview:" + selected, stage: "progressive",
          sentenceIds: [], example: "", incorrect: "", reviewFlag: "" } : undefined} />
      {stages.length > 1 && <div className="flex gap-2">
        <Button type="button" variant="outline" disabled={selected === 0} onClick={() => setIndex(selected - 1)}>Previous point</Button>
        <Button type="button" variant="outline" disabled={selected === stages.length - 1} onClick={() => setIndex(selected + 1)}>Next point</Button>
      </div>}
    </details>
  );
}
