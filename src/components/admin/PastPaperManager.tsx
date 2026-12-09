import { useState } from "react";
import {PastPaperAIImport} from "./PastPaperAIImport";
import {useAuth} from "@/components/AuthGate";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { savePastPaperDraft, listPastPaperDrafts, loadPastPaperDraft, updatePastPaperDraft, deletePastPaperDraft, reviewPublishPastPaper, unpublishPastPaper } from "@/lib/past-papers/drafts.functions";
import { BookOpen, FileJson, Download, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { parsePastPaperImport, type PastPaperImport } from "@/lib/past-papers/import-schema";

export function PastPaperManager() {
  const {session}=useAuth();
  const [raw, setRaw] = useState("");
  const [paper, setPaper] = useState<PastPaperImport | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState("");
  const [notice, setNotice] = useState("");
  const [selected,setSelected]=useState<{id:string;revision:number;publishedAt:string|null}|null>(null);
  const [dirty,setDirty]=useState(false);
  const [checks,setChecks]=useState([false,false,false]);
  const update=useServerFn(updatePastPaperDraft), remove=useServerFn(deletePastPaperDraft), publish=useServerFn(reviewPublishPastPaper), unpublish=useServerFn(unpublishPastPaper);
  async function act(kind:"update"|"delete"|"publish"|"unpublish"){
    if(!selected||busy)return;
    if(kind==="delete"&&!window.confirm("Permanently delete this draft?"))return;
    setBusy(true);setError("");setNotice("");
    try{
      const version={id:selected.id,revision:selected.revision};
      if(kind==="update"){await update({data:{...version,raw}});}
      if(kind==="delete"){await remove({data:version});setSelected(null);setRaw("");setPaper(null);}
      if(kind==="publish"){await publish({data:{...version,sourceVerified:true,answersVerified:true,rightsConfirmed:true}});}
      if(kind==="unpublish"){await unpublish({data:version});}
      if(kind!=="delete"){const r=await readDraft({data:selected.id});setSelected({id:selected.id,revision:r.revision,publishedAt:r.publishedAt});setRaw(JSON.stringify(r.paper,null,2));setPaper(r.paper);}
      setDirty(false);setChecks([false,false,false]);setNotice("Draft "+kind+" completed.");await drafts.refetch();
    }catch(e){setError(e instanceof Error?e.message:"Action failed");}
    finally{setBusy(false);}
  }
  const save = useServerFn(savePastPaperDraft);
  const list = useServerFn(listPastPaperDrafts);
  const readDraft = useServerFn(loadPastPaperDraft);
  const drafts = useQuery({queryKey:["grade12-past-paper-drafts",session?.user.id],queryFn:()=>list(),enabled:false,retry:false});
  async function persist() {
    if (!paper || busy) return;
    setBusy(true); setError(""); setNotice("");
    try { const result=await save({data:raw}); setNotice("Draft saved: "+result.id);setSelected({id:result.id,revision:1,publishedAt:null});setDirty(false);setChecks([false,false,false]); await drafts.refetch(); }
    catch(e){setError(e instanceof Error?e.message:"Could not save draft");}
    finally{setBusy(false);}
  }
  async function openDraft(id:string){
    setBusy(true);setError("");setNotice("");
    try{const result=await readDraft({data:id});setRaw(JSON.stringify(result.paper,null,2));setPaper(result.paper);setSelected({id,revision:result.revision,publishedAt:result.publishedAt});setDirty(false);setChecks([false,false,false]);setFile("");}
    catch(e){setError(e instanceof Error?e.message:"Could not load draft");}
    finally{setBusy(false);}
  }
  function change(value: string) { setRaw(value); setPaper(null); setError("");setDirty(true);setChecks([false,false,false]); }
  function validate() {
    setPaper(null); setError("");
    try { setPaper(parsePastPaperImport(raw)); }
    catch (e) { setError(e instanceof Error ? e.message : "Invalid JSON"); }
  }
  async function load(input: File) {
    setBusy(true); setPaper(null); setError(""); setRaw(""); setSelected(null); setFile(input.name);
    try {
      if (input.size > 2_000_000) throw new Error("Import exceeds 2 MB");
      change(await input.text());
    } catch (e) { setError(e instanceof Error ? e.message : "Could not read file"); }
    finally { setBusy(false); }
  }
  function editQuestion(si:number,qi:number,patch:Partial<PastPaperImport["sections"][number]["questions"][number]>) {
    if(!paper||busy||selected?.publishedAt)return;
    const next={...paper,sections:paper.sections.map((s,i)=>i===si?{...s,questions:s.questions.map((q,j)=>j===qi?{...q,...patch}:q)}:s)};
    setPaper(next);setRaw(JSON.stringify(next,null,2));setDirty(true);setChecks([false,false,false]);setError("");
  }
  function download() {
    if (!paper) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(paper, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = "grade12-past-paper-draft.json";
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <div className="space-y-5">
    <section className="rounded-2xl border bg-card p-5">
      <div className="flex items-center gap-3"><BookOpen className="size-5 text-primary" /><div><h2 className="font-semibold">Grade 12 English · Past Papers</h2><p className="text-sm text-muted-foreground">2024 onwards · Admin workspace</p></div></div>
      <p className="mt-4 text-sm text-muted-foreground">Review & publishing require migration 0049. Only reviewed official papers can be published.</p>
      <div className="mt-4 grid gap-2 sm:grid-cols-3">{["Import & validate", "Review original paper", "Approve & publish"].map((label, i) => <div key={label} className="rounded-xl border p-3 text-sm"><span className="font-semibold">{i+1}. {label}</span><p className="mt-1 text-xs text-muted-foreground">{i===0?"Available locally":i===1?"Manual review":"Admin approval"}</p></div>)}</div>
    </section>
    <section className="rounded-2xl border bg-card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Saved drafts</h2><Button variant="outline" disabled={busy||drafts.isFetching} onClick={()=>void drafts.refetch()}>Load saved drafts</Button></div>
      {drafts.error && <p role="alert" className="text-sm text-destructive">{drafts.error.message}</p>}
      {drafts.data?.length===0 && <p className="text-sm text-muted-foreground">No saved drafts.</p>}
      {drafts.data?.map(d=><div key={d.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2"><span className="text-sm">{d.exam_year} · {d.region} · {d.paper_code} · {d.published_at?"Published":"Draft"}</span><Button variant="outline" size="sm" disabled={busy} onClick={()=>void openDraft(d.id)}>Open</Button></div>)}
      {notice && <p role="status" className="break-all text-sm text-primary">{notice}</p>}
    </section>
    <section className="rounded-2xl border bg-card p-5 space-y-4">
      <div className="flex justify-end"><Button variant="outline" disabled={busy} onClick={()=>{setSelected(null);setRaw("");setPaper(null);setDirty(false);setChecks([false,false,false]);setFile("");}}>New draft</Button></div><h2 className="flex items-center gap-2 font-semibold"><FileJson className="size-5 text-primary" /> Import JSON draft</h2>
      <label className="block text-sm font-medium">Select JSON file<input type="file" accept=".json,application/json" disabled={busy} className="mt-2 block w-full text-sm" onChange={e=>{const f=e.currentTarget.files?.[0]; if(f) void load(f); e.currentTarget.value="";}} /></label>
      {file && <p className="break-all text-xs text-muted-foreground">{file}</p>}
      <label className="block text-sm font-medium">Or paste / edit JSON<textarea value={raw} disabled={busy||!!selected?.publishedAt} onChange={e=>change(e.target.value)} rows={10} className="mt-2 w-full rounded-xl border bg-background p-3 font-mono text-xs" placeholder="Paste schemaVersion 1 JSON here" /></label>
      <div className="flex flex-wrap gap-2"><Button disabled={busy || !raw.trim()} onClick={validate}>Validate draft</Button><Button variant="outline" disabled={!paper || busy} onClick={download}><Download className="size-4" /> Export validated JSON</Button></div>
      {error && <pre role="alert" className="whitespace-pre-wrap break-words rounded-lg border border-destructive/30 p-3 text-xs text-destructive">{error}</pre>}
    </section>
    <PastPaperAIImport disabled={busy} onDraft={p=>{setSelected(null);setFile("");setRaw(JSON.stringify(p,null,2));setPaper(p);setDirty(true);setChecks([false,false,false]);setError("");setNotice("AI draft loaded. Review before saving.");}} />
    {paper && <section className="rounded-2xl border bg-card p-5 space-y-4">
      <h2 className="flex items-center gap-2 font-semibold"><CheckCircle2 className="size-5 text-primary" /> Validated draft — not source verified</h2>
      <p className="text-sm">{paper.year} · {paper.region} · {paper.paperCode} · {paper.paperType}</p>
      <p className="break-words text-xs text-muted-foreground">Source: {paper.sourceReference}</p>
      {paper.sections.map((s,si)=><details key={s.key} className="rounded-xl border p-3"><summary className="cursor-pointer font-medium">{s.key} · {s.questions.length} questions</summary><p className="mt-2 whitespace-pre-wrap text-sm">{s.instructions}</p>{s.passages.map(p=><p key={p.key} className="mt-3 whitespace-pre-wrap rounded-lg bg-muted p-3 text-sm">{p.key}: {p.text}</p>)}{s.questions.map((q,qi)=><div key={q.number} className="mt-3 border-t pt-3 text-sm"><p className="font-medium">{q.number}.</p>{selected?.publishedAt?<p className="whitespace-pre-wrap">{q.text}</p>:<label className="block text-xs">Question text<textarea disabled={busy} className="block w-full rounded-lg border bg-background p-2 text-sm" rows={3} value={q.text} onChange={e=>editQuestion(si,qi,{text:e.target.value})}/></label>}<p className="mt-1 text-xs text-muted-foreground">Marks: {q.marks??"Not recorded"} · {q.topics.join(", ")||"Unclassified"}</p>{selected?.publishedAt?<p className="mt-2 whitespace-pre-wrap">Answers: {q.acceptedAnswers.join("\n")||"Not supplied"}</p>:<label className="mt-2 block text-xs">Answers (one per line)<textarea disabled={busy} className="block w-full rounded-lg border bg-background p-2 text-sm" rows={3} value={q.acceptedAnswers.join("\n")} onChange={e=>editQuestion(si,qi,{acceptedAnswers:e.target.value.split("\n")})}/></label>}{q.markingCriteria&&<p className="mt-1 whitespace-pre-wrap">{q.markingCriteria}</p>}</div>)}</details>)}
      {selected&&!selected.publishedAt&&!dirty&&<div className="space-y-2 rounded-xl border p-3">{["I compared the questions with the original source.","I reviewed the answers and marking criteria.","I confirmed permission to use this paper."].map((label,i)=><label key={label} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={checks[i]} disabled={busy} onChange={e=>setChecks(old=>old.map((v,j)=>j===i?e.target.checked:v))}/>{label}</label>)}</div>}
      <div className="flex flex-wrap gap-2">{!selected?<Button disabled={busy} onClick={()=>void persist()}>Save new draft</Button>:selected.publishedAt?<Button disabled={busy} onClick={()=>void act("unpublish")}>Unpublish</Button>:<><Button disabled={busy||!dirty} onClick={()=>void act("update")}>Update saved draft</Button><Button disabled={busy||dirty||!checks.every(Boolean)} onClick={()=>void act("publish")}>Approve & publish</Button><Button variant="destructive" disabled={busy} onClick={()=>void act("delete")}>Delete draft</Button></>}</div>
    </section>}
  </div>;
}
