import { useState } from "react";
import {CompactSectionReview,ContinuationMerge} from "./CompactSectionReview";
import {mergeContinuation,approveReviewedSection,approveAllReviewedAnswers,hasAnswer} from "@/lib/past-papers/review";
import {publicationIssues,type PublicationIssue} from "@/lib/past-papers/publication";
import {PublicationReadiness} from "./PublicationReadiness";
import {PaperExpressionBox,PaperPassages,PaperDialogueLine} from "@/components/PaperDialogue";
import {ExpressionSplitEditor} from "./ExpressionSplitEditor";
import {sharedPassages} from "@/lib/past-papers/context";
import {expressionBoxes,isDialogue} from "@/lib/past-papers/dialogue";
import {generatePastPaperAnswers} from "@/lib/past-papers/answers.functions";
import {applySuggestion} from "@/lib/past-papers/answers";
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
  const generateAnswers=useServerFn(generatePastPaperAnswers);
  const [answerProgress,setAnswerProgress]=useState("");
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
    const next={...paper,sections:paper.sections.map((s,i)=>i===si?{...s,questions:s.questions.map((q,j)=>j===qi?{...q,...patch,...(patch.text!==undefined?{aiAnswerPending:q.aiAnswerPending||!!q.explanation||q.acceptedAnswers.length>0||!!q.markingCriteria}:{} )}:q)}:s)};
    setPaper(next);setRaw(JSON.stringify(next,null,2));setDirty(true);setChecks([false,false,false]);setError("");
  }
  function editSection(si:number,patch:Partial<Pick<PastPaperImport["sections"][number],"key"|"instructions"|"expressions"|"passages">>) {
    if(!paper||busy||selected?.publishedAt)return;
    const next={...paper,sections:paper.sections.map((s,i)=>i===si?{...s,...patch,questions:s.questions.map(q=>({...q,aiAnswerPending:q.aiAnswerPending||hasAnswer(q)}))}:s)};
    setPaper(next);setRaw(JSON.stringify(next,null,2));setDirty(true);setChecks([false,false,false]);
  }
  async function generate(si?:number,qi?:number){
    if(!paper||busy||selected?.publishedAt)return;
    let next:PastPaperImport;
    try{next=parsePastPaperImport(raw);}catch{setError("Validate and correct the draft before generating answers.");return;}
    const jobs=next.sections.flatMap((s,i)=>si!==undefined&&si!==i?[]:s.questions.flatMap((q,j)=>qi!==undefined&&qi!==j?[]:qi===undefined&&(q.acceptedAnswers.length||q.markingCriteria)?[]:[{i,j}]));
    if(!jobs.length){setAnswerProgress("No unanswered questions in this selection.");return;}
    if(qi!==undefined&&!window.confirm("Generate an unverified suggestion? Existing answers will be replaced only if generation succeeds."))return;
    setBusy(true);setChecks([false,false,false]);setError("");let nextRevision=selected?.revision??0;let completed=0;const failures:string[]=[];const contextSources=new Set<string>();
    try{
      for(let offset=0;offset<jobs.length;){
        const first=jobs[offset];const batch=jobs.slice(offset,offset+5).filter(j=>j.i===first.i);offset+=batch.length;
        const s=next.sections[first.i];setAnswerProgress("Generating "+Math.min(offset,jobs.length)+" / "+jobs.length+" questions…");
        try{
          const r=await generateAnswers({data:{sectionKey:s.key,instructions:s.instructions,passages:s.passages,sharedContext:sharedPassages(next.sections,s),expressions:s.expressions,dialogueContext:isDialogue(s)?s.questions.map(q=>({number:q.number,text:q.text})):undefined,questions:batch.map(({j})=>{const q=s.questions[j];return {number:q.number,text:q.text,marks:q.marks,passageKey:q.passageKey};})}});
          for(const source of r.sources)contextSources.add(source);
          for(const {j} of batch){const q=s.questions[j];const suggestion=r.suggestions.find(a=>a.number===q.number);if(!suggestion)continue;const updated=applySuggestion(q,suggestion);if(updated===q){failures.push(s.key+" / "+q.number+": "+(suggestion.reason||"Needs manual review"));continue;}s.questions[j]=updated;completed++;}
          next={...next,sections:[...next.sections]};setPaper(structuredClone(next));setRaw(JSON.stringify(next,null,2));setDirty(true);
          // Persist completed batches to the existing private draft using optimistic revision checks.
          if(selected&&completed>0){const saved=await update({data:{id:selected.id,revision:nextRevision,raw:JSON.stringify(next)}});nextRevision=saved.revision;setSelected({...selected,revision:nextRevision});setDirty(false);}
        }catch(e){failures.push(s.key+": "+(e instanceof Error?e.message:"Generation failed"));if(selected&&failures.at(-1)?.includes("Update failed"))break;}
      }
    }finally{setBusy(false);setAnswerProgress(completed+" / "+jobs.length+" suggestions generated. Review individually. "+(selected?"Completed batches were checkpointed when save succeeded.":"Save this draft to retain results."));if(contextSources.size)setNotice("AI context supplied: "+[...contextSources].join(" | "));if(failures.length)setError(failures.join("\n"));await drafts.refetch();}
  }
  function applyDraft(next:PastPaperImport){
    setPaper(next);setRaw(JSON.stringify(next,null,2));setDirty(true);setChecks([false,false,false]);setError("");
  }
  function mergeSection(source:number,target:number){
    if(!paper||busy||selected?.publishedAt)return;
    try{applyDraft(mergeContinuation(paper,source,target));setNotice("Sections merged. Original target instructions and marks retained. Review all merged answers, then save.");}catch(e){setError(e instanceof Error?e.message:"Merge failed");}
  }
  function approveAll(){
    if(!paper||busy||selected?.publishedAt)return;
    const count=paper.sections.flatMap(s=>s.questions).filter(q=>q.aiAnswerPending&&hasAnswer(q)).length;
    if(!count)return;
    if(!window.confirm("Approve all "+count+" pending answers? Confirm that you have checked them against the existing answer keys or reliable sources. This does not publish the paper."))return;
    try{applyDraft(approveAllReviewedAnswers(paper));setNotice(count+" answers approved. Save the draft before publication.");}catch(e){setError(e instanceof Error?e.message:"Bulk approval failed");}
  }
  function approveSection(si:number,numbers:string[]){
    if(!paper||busy||selected?.publishedAt)return;
    try{applyDraft(approveReviewedSection(paper,si,numbers));}catch(e){setError(e instanceof Error?e.message:"Review failed");}
  }
  function jumpToIssue(issue:PublicationIssue){
    if(issue.sectionIndex===undefined){document.getElementById("past-paper-raw")?.focus();return;}
    const si=issue.sectionIndex;
    const section=document.getElementById("paper-section-"+si);
    if(section instanceof HTMLDetailsElement)section.open=true;
    const id=issue.field==="instructions"?"paper-instructions-"+si:issue.field==="passage"?"paper-passage-"+si+"-"+issue.passageIndex:issue.field==="text"?"paper-question-text-"+si+"-"+issue.questionIndex:issue.field==="answer"?"paper-question-"+si+"-"+issue.questionIndex:"paper-expression-"+si;
    const target=document.getElementById(id)??section;
    target?.scrollIntoView({block:"center",behavior:"smooth"});
    if(target instanceof HTMLTextAreaElement||target instanceof HTMLInputElement)target.focus({preventScroll:true});
    else target?.querySelector<HTMLElement>("textarea, input, button")?.focus({preventScroll:true});
  }
  const issues=paper?publicationIssues(paper):[];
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
      <label className="block text-sm font-medium">Or paste / edit JSON<textarea id="past-paper-raw" value={raw} disabled={busy||!!selected?.publishedAt} onChange={e=>change(e.target.value)} rows={10} className="mt-2 w-full rounded-xl border bg-background p-3 font-mono text-xs" placeholder="Paste schemaVersion 1 JSON here" /></label>
      <div className="flex flex-wrap gap-2"><Button disabled={busy || !raw.trim()} onClick={validate}>Validate draft</Button><Button variant="outline" disabled={!paper || busy} onClick={download}><Download className="size-4" /> Export validated JSON</Button></div>
      {error && <pre role="alert" className="whitespace-pre-wrap break-words rounded-lg border border-destructive/30 p-3 text-xs text-destructive">{error}</pre>}
    </section>
    <PastPaperAIImport disabled={busy} onDraft={p=>{setSelected(null);setFile("");setRaw(JSON.stringify(p,null,2));setPaper(p);setDirty(true);setChecks([false,false,false]);setError("");setNotice("AI draft loaded. Review before saving.");}} />
    {paper && <section className="rounded-2xl border bg-card p-5 space-y-4">
      <h2 className="flex items-center gap-2 font-semibold"><CheckCircle2 className="size-5 text-primary" /> Validated draft — not source verified</h2>
      <p className="text-sm">{paper.year} · {paper.region} · {paper.paperCode} · {paper.paperType}</p>
      {selected?.publishedAt?<p className="break-words text-xs text-muted-foreground">Source: {paper.sourceReference}</p>:<label className="block text-sm font-medium">Source reference<input className="mt-1 block w-full rounded border bg-background p-2" disabled={busy} value={paper.sourceReference} onChange={e=>applyDraft({...paper,sourceReference:e.target.value})}/></label>}
      {!selected?.publishedAt&&<div className="rounded-xl border p-3 space-y-2"><h3 className="font-semibold">AI Answer & Review</h3><p className="text-sm">AI suggestions are not official answers. Existing answers are preserved in batch mode. Review every suggestion before publishing.</p><Button disabled={busy} onClick={()=>void generate()}>Generate all missing answers</Button><p className="text-sm" role="status">{answerProgress}</p></div>}
      {!selected?.publishedAt&&<div className="rounded-xl border p-3 space-y-2"><h3 className="font-semibold">Answer review progress</h3><p className="text-sm">{paper.sections.flatMap(s=>s.questions).filter(q=>hasAnswer(q)&&!q.aiAnswerPending).length} / {paper.sections.flatMap(s=>s.questions).length} answers with no pending review</p><progress className="w-full accent-primary" value={paper.sections.flatMap(s=>s.questions).filter(q=>hasAnswer(q)&&!q.aiAnswerPending).length} max={paper.sections.flatMap(s=>s.questions).length}/><div className="flex flex-wrap items-center gap-2"><Button disabled={busy||!paper.sections.some(s=>s.questions.some(q=>q.aiAnswerPending&&hasAnswer(q)))} onClick={approveAll}>Approve all answers ({paper.sections.flatMap(s=>s.questions).filter(q=>q.aiAnswerPending&&hasAnswer(q)).length})</Button><p className="text-xs text-muted-foreground">Use after checking the existing answer key. Missing answers and source issues remain blocked.</p></div></div>}
      {!selected?.publishedAt&&<PublicationReadiness paper={paper} issues={issues} dirty={dirty} saved={!!selected} onJump={jumpToIssue}/>}
      {paper.sections.map((s,si)=><details id={"paper-section-"+si} key={si} className="rounded-xl border p-3"><summary className="cursor-pointer font-medium">{s.key} · {s.questions.length} questions</summary>{selected?.publishedAt?<p className="mt-2 whitespace-pre-wrap text-sm">{s.instructions}</p>:<div className="mt-2 space-y-2"><label className="block text-xs">Section identifier<input disabled={busy} className="block w-full rounded border bg-background p-2" value={s.key} onChange={e=>editSection(si,{key:e.target.value})}/></label><label className="block text-xs">Original instructions<textarea id={"paper-instructions-"+si} disabled={busy} className="block w-full rounded border bg-background p-2" value={s.instructions} onChange={e=>editSection(si,{instructions:e.target.value})}/></label><Button variant="outline" disabled={busy} onClick={()=>void generate(si)}>Generate section missing answers</Button><ContinuationMerge key={JSON.stringify(paper.sections.map(x=>x.key))+"-"+si} sections={paper.sections} sourceIndex={si} disabled={busy} onMerge={target=>mergeSection(si,target)}/><CompactSectionReview key={JSON.stringify([selected?.id??"new",s.key])} section={s} disabled={busy} onApprove={numbers=>approveSection(si,numbers)}/></div>}<div id={"paper-expression-"+si}><PaperExpressionBox section={s} disabled={busy} onChange={selected?.publishedAt?undefined:values=>editSection(si,{expressions:values})}/></div>{!selected?.publishedAt&&(isDialogue(s)||expressionBoxes(s).length>0||!!s.expressions?.length)&&<ExpressionSplitEditor key={JSON.stringify([selected?.id??"new",si,s.key,expressionBoxes(s)])} source={expressionBoxes(s).map(p=>p.text).join("\n")||s.expressions?.join("\n")||""} instructions={s.instructions} disabled={busy} onApply={values=>editSection(si,{expressions:values})}/>}{selected?.publishedAt?<PaperPassages section={s}/>:s.passages.map((p,pi)=><label key={p.key} className="mt-3 block text-xs font-medium">Original passage / OCR box: {p.key}<textarea id={"paper-passage-"+si+"-"+pi} disabled={busy} rows={5} className="mt-1 w-full rounded-lg border bg-background p-2 text-sm" value={p.text} onChange={e=>editSection(si,{passages:s.passages.map((old,j)=>j===pi?{...old,text:e.target.value}:old)})}/></label>)}{sharedPassages(paper.sections,s).map(p=><div key={p.key} className="my-2 rounded-lg border p-3 text-sm"><p className="font-medium">Shared exam passage from {p.sourceSection}</p><p className="whitespace-pre-wrap">{p.text}</p></div>)}{isDialogue(s)&&<details className="my-3 rounded-xl border p-3"><summary className="cursor-pointer font-medium text-sm">Full dialogue preview</summary>{s.questions.map(q=><PaperDialogueLine key={q.number} text={q.text}/>)}</details>}{s.questions.map((q,qi)=><div id={"paper-question-"+si+"-"+qi} key={q.number} className="mt-3 border-t pt-3 text-sm"><p className="font-medium">{q.number}.</p>{isDialogue(s)&&<PaperDialogueLine text={q.text}/>}{selected?.publishedAt?(isDialogue(s)?null:<p className="whitespace-pre-wrap">{q.text}</p>):<label className="block text-xs">Question text<textarea id={"paper-question-text-"+si+"-"+qi} disabled={busy} className="block w-full rounded-lg border bg-background p-2 text-sm" rows={3} value={q.text} onChange={e=>editQuestion(si,qi,{text:e.target.value})}/></label>}<p className="mt-1 text-xs text-muted-foreground">Marks: {q.marks??"Not recorded"} · {q.topics.join(", ")||"Unclassified"}</p>{selected?.publishedAt?<p className="mt-2 whitespace-pre-wrap">Answers: {q.acceptedAnswers.join("\n")||"Not supplied"}</p>:<label className="mt-2 block text-xs">Answers (one per line)<textarea disabled={busy} className="block w-full rounded-lg border bg-background p-2 text-sm" rows={3} value={q.acceptedAnswers.join("\n")} onChange={e=>editQuestion(si,qi,{acceptedAnswers:e.target.value.split("\n").filter(x=>x.trim()),aiAnswerPending:true})}/></label>}{selected?.publishedAt?<>{q.markingCriteria&&<p>{q.markingCriteria}</p>}{q.explanation&&<p>{q.explanation}</p>}</>:<div className="mt-2 space-y-2"><label className="block text-xs">Suggested marking criteria<textarea disabled={busy} className="block w-full rounded border bg-background p-2" value={q.markingCriteria??""} onChange={e=>editQuestion(si,qi,{markingCriteria:e.target.value||undefined,aiAnswerPending:true})}/></label><label className="block text-xs">Explanation (Burmese)<textarea disabled={busy} className="block w-full rounded border bg-background p-2" value={q.explanation??""} onChange={e=>editQuestion(si,qi,{explanation:e.target.value||undefined,aiAnswerPending:true})}/></label><Button size="sm" variant="outline" disabled={busy} onClick={()=>void generate(si,qi)}>Generate answer</Button>{q.aiAnswerPending&&<div className="rounded border p-2"><p className="text-xs">Unverified AI suggestion</p><Button size="sm" variant="outline" disabled={busy} onClick={()=>{if(window.confirm("I have checked this answer and rubric against the question and reliable references."))editQuestion(si,qi,{aiAnswerPending:false});}}>Mark answer reviewed</Button></div>}</div>}</div>)}</details>)}
      {selected&&!selected.publishedAt&&!dirty&&<div className="space-y-2 rounded-xl border p-3">{["I compared the questions with the original source.","I reviewed the answers and marking criteria.","I confirmed permission to use this paper."].map((label,i)=><label key={label} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={checks[i]} disabled={busy} onChange={e=>setChecks(old=>old.map((v,j)=>j===i?e.target.checked:v))}/>{label}</label>)}</div>}
      <div className="flex flex-wrap gap-2">{!selected?<Button disabled={busy} onClick={()=>void persist()}>Save new draft</Button>:selected.publishedAt?<Button disabled={busy} onClick={()=>void act("unpublish")}>Unpublish</Button>:<><Button disabled={busy||!dirty} onClick={()=>void act("update")}>Update saved draft</Button><Button disabled={busy||dirty||issues.length>0||!checks.every(Boolean)} onClick={()=>void act("publish")}>Approve & publish</Button><Button variant="destructive" disabled={busy} onClick={()=>void act("delete")}>Delete draft</Button></>}</div>
    </section>}
  </div>;
}
