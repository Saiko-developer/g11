import {useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {Button} from "@/components/ui/button";
import {extractPastPaper,testPastPaperProviders} from "@/lib/past-papers/extract.functions";
import type {PastPaperImport} from "@/lib/past-papers/import-schema";
import {recognizePages,reviewedToText,type ReviewedPage} from "@/lib/past-papers/ocr-browser";
import {preparePdf,type PreparedPage} from "@/lib/past-papers/pdf-browser";
import {mergePagePapers} from "@/lib/past-papers/merge-pages";
import {extractionInput} from "@/lib/past-papers/extraction";
type Props={disabled:boolean;onDraft:(paper:PastPaperImport)=>void};
export function PastPaperAIImport({disabled,onDraft}:Props){
 const extract=useServerFn(extractPastPaper);
 const test=useServerFn(testPastPaperProviders);
 const [testing,setTesting]=useState(false),[testResults,setTestResults]=useState<{provider:string;ok:boolean;model:string;detail:string;ms:number}[]>([]),[used,setUsed]=useState("");
 async function check(){setTesting(true);setError("");setTestResults([]);try{setTestResults(await test());}catch(e){setError(e instanceof Error?e.message:"Connection test failed");}finally{setTesting(false);}}
 const [file,setFile]=useState<File|null>(null),[year,setYear]=useState("2025"),[region,setRegion]=useState(""),[code,setCode]=useState(""),[source,setSource]=useState(""),[kind,setKind]=useState<"matriculation"|"official_sample"|"school_mock">("matriculation");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[warnings,setWarnings]=useState<string[]>([]),[draft,setDraft]=useState<PastPaperImport|null>(null);
 const [pages,setPages]=useState<PreparedPage[]>([]),[done,setDone]=useState<Record<number,{paper:PastPaperImport;warnings:string[];provider:string;model:string}>>({}),[progress,setProgress]=useState(""),[failed,setFailed]=useState<number[]>([]);
 const [reviewed,setReviewed]=useState<ReviewedPage[]>([]);
 function reset(){setReviewed([]);setDraft(null);setWarnings([]);setError("");setPages([]);setDone({});setProgress("");setFailed([]);}
 async function processPages(input:PreparedPage[],existing:typeof done){
  const results={...existing};const errors:string[]=[];const bad:number[]=[];
  for(const p of input){
   if(results[p.number])continue;
   setProgress("Extracting page "+p.number+" of "+input.length+" ("+(p.mime==="text/plain"?"text":"image")+")");
   try{const data=extractionInput.parse({mime:p.mime,base64:p.base64,year:Number(year),region,paperCode:code,sourceReference:source,paperType:kind});const r=await extract({data});results[p.number]=r;setDone({...results});}
   catch(e){bad.push(p.number);errors.push("Page "+p.number+": "+(e instanceof Error?e.message:"Extraction failed."));}
  }
  setFailed(bad);setProgress(Object.keys(results).length+" / "+input.length+" pages completed");
  if(bad.length){setError(errors.join("\n"));return;}
  const ordered=input.map(p=>results[p.number]);
  const merged=mergePagePapers(ordered.map(r=>r.paper));
  setDraft(merged.paper);setWarnings(["Review page boundaries and original layout. Page-wise AI extraction may miss continuations.",...merged.warnings,...ordered.flatMap((r,i)=>r.warnings.map(w=>"Page "+(i+1)+": "+w))]);setUsed(ordered.map((r,i)=>"Page "+(i+1)+": "+r.provider+" · "+r.model).join(" | "));
 }
 async function retryPages(){if(busy||disabled||!pages.length)return;setBusy(true);setError("");try{await processPages(pages,done);}catch(e){setError(e instanceof Error?e.message:"Merge failed");}finally{setBusy(false);}}
 async function run(){
  if(!file||busy||disabled)return;
  reset();setBusy(true);
  try{
   if(file.size>4000000)throw new Error("Maximum file size is 4 MB.");
   if(file.type==="application/pdf"||/\.pdf$/i.test(file.name)){const prepared=await preparePdf(file,setProgress);setPages(prepared);const scanned=await recognizePages(prepared,setProgress);setReviewed(scanned);setProgress("OCR complete. Review every page before AI extraction.");return;}
   const bytes=new Uint8Array(await file.arrayBuffer());let binary="";
   for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
   const mime=file.type||(/\.docx$/i.test(file.name)?"application/vnd.openxmlformats-officedocument.wordprocessingml.document":/\.pdf$/i.test(file.name)?"application/pdf":/\.png$/i.test(file.name)?"image/png":/\.webp$/i.test(file.name)?"image/webp":"image/jpeg");
   const data=extractionInput.parse({mime,base64:btoa(binary),year:Number(year),region,paperCode:code,sourceReference:source,paperType:kind});
   const r=await extract({data});setDraft(r.paper);setWarnings(r.warnings);setUsed(r.provider+" · "+r.model+(r.attempts.length?" | "+r.attempts.join(" | "):""));
  }catch(e){setError(e instanceof Error?e.message:"Extraction failed.");}finally{setBusy(false);}
 }
 async function structureReviewed(){if(busy||disabled)return;setBusy(true);setError("");setDraft(null);try{const input=reviewed.map(reviewedToText);setPages(input);await processPages(input,done);}catch(e){setError(e instanceof Error?e.message:"Extraction failed");}finally{setBusy(false);}}
 const locked=disabled||busy||testing;
 return <section className="rounded-2xl border bg-card p-5 space-y-3">
 <h2 className="font-semibold">AI Past Paper Import</h2><p className="text-sm text-muted-foreground">PDF, PNG, JPEG, WebP or DOCX · up to 4 MB. Local English OCR for PDF; text uses Kilo Free → OpenRouter Free → Gemini. Runtime quota applies. Only upload documents you may share with these providers; no student personal data. Only creates an unsaved draft.</p>
 <Button variant="outline" disabled={locked} onClick={()=>void check()}>{testing?"Testing providers…":"Test AI connections"}</Button>
 {testResults.length>0&&<div className="rounded-lg border p-3 space-y-2">{testResults.map(r=><p key={r.provider} className="text-sm">{r.provider}: {r.ok?"PASS":"FAIL"} · {r.detail} · {r.ms} ms {r.model&&"· "+r.model}</p>)}<p className="text-xs text-muted-foreground">Text connectivity only; does not verify document support. Gemini test may use runtime quota.</p></div>}
 <fieldset disabled={locked} className="grid gap-3 sm:grid-cols-2">
 <label className="text-sm">Exam year<input className="block w-full rounded-lg border bg-background p-2" type="number" min={2024} max={2100} value={year} onChange={e=>{setYear(e.target.value);reset();}}/></label>
 <label className="text-sm">Region<input className="block w-full rounded-lg border bg-background p-2" value={region} onChange={e=>{setRegion(e.target.value);reset();}}/></label>
 <label className="text-sm">Paper code<input className="block w-full rounded-lg border bg-background p-2" value={code} onChange={e=>{setCode(e.target.value);reset();}}/></label>
 <label className="text-sm">Paper type<select className="block w-full rounded-lg border bg-background p-2" value={kind} onChange={e=>{setKind(e.target.value as typeof kind);reset();}}><option value="matriculation">Matriculation</option><option value="official_sample">Official sample</option><option value="school_mock">School mock</option></select></label>
 <label className="text-sm sm:col-span-2">Original source reference<input className="block w-full rounded-lg border bg-background p-2" value={source} onChange={e=>{setSource(e.target.value);reset();}}/></label>
 <label className="text-sm sm:col-span-2">Document<input className="block w-full" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.docx" onChange={e=>{setFile(e.target.files?.[0]??null);reset();}}/></label>
 </fieldset><Button disabled={locked||!file||!region.trim()||!code.trim()||!source.trim()} onClick={()=>void run()}>{busy?"Processing…":file&&(/\.pdf$/i.test(file.name)||file.type==="application/pdf")?"Read PDF with OCR":"Extract questions"}</Button>
 {reviewed.length>0&&<div className="space-y-3 rounded-xl border p-3"><h3 className="font-semibold">Review extracted page text</h3><p className="text-sm">Compare with the original PDF. OCR can misread blanks, numbers and punctuation. No AI request has been made for OCR.</p>{reviewed.map((p,i)=><details key={p.number}><summary className="cursor-pointer">Page {p.number} · {p.confidence===null?"Text":Math.round(p.confidence)+"% OCR confidence"}</summary>{p.mime!=="text/plain"&&<img className="my-2 max-h-96 w-auto border" alt={"Original page "+p.number} src={"data:"+p.mime+";base64,"+p.base64}/>}<textarea aria-label={"Page "+p.number+" text"} className="w-full rounded border bg-background p-2 font-mono text-sm" rows={12} disabled={locked} value={p.text} onChange={e=>{const text=e.target.value;setReviewed(old=>old.map((x,j)=>j===i?{...x,text}:x));setDone(old=>{const next={...old};delete next[p.number];return next;});setDraft(null);setFailed([]);}}/>{p.error&&<p className="text-xs text-destructive">{p.error}</p>}</details>)}<Button disabled={locked||reviewed.some(p=>!p.text.trim())} onClick={()=>void structureReviewed()}>Extract reviewed text with AI</Button></div>}
 {progress&&<p role="status" className="text-sm">{progress}</p>}
 {pages.length>0&&<div className="flex flex-wrap gap-2">{pages.map(p=><span key={p.number} className="rounded border px-2 py-1 text-xs">Page {p.number} · {p.mime==="text/plain"?"Text":"Image"} · {done[p.number]?"Done":failed.includes(p.number)?"Failed":"Pending"}</span>)}</div>}
 {failed.length>0&&<Button variant="outline" disabled={locked} onClick={()=>void retryPages()}>Retry failed pages ({failed.length})</Button>}
 {error&&<p role="alert" className="whitespace-pre-wrap text-sm text-destructive">{error}</p>}
 {draft&&<div className="rounded-lg border p-3 space-y-2"><p className="text-xs break-words">{used}</p><p>{draft.sections.length} sections · {draft.sections.reduce((n,s)=>n+s.questions.length,0)} questions extracted.</p><p className="text-sm">Always compare every question with the original. AI can miss content. Missing answers must be supplied manually.</p>{warnings.length>0&&<ul className="list-disc pl-5 text-sm">{warnings.map((w,i)=><li key={i}>{w}</li>)}</ul>}<Button variant="outline" disabled={locked} onClick={()=>{if(window.confirm("Replace current unsaved editor contents with extracted draft?")){onDraft(draft);setDraft(null);}}}>Use extracted draft</Button></div>}
 </section>;
}
