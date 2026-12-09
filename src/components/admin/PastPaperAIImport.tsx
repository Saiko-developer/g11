import {useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {Button} from "@/components/ui/button";
import {extractPastPaper,testPastPaperProviders} from "@/lib/past-papers/extract.functions";
import type {PastPaperImport} from "@/lib/past-papers/import-schema";
import {extractionInput} from "@/lib/past-papers/extraction";
type Props={disabled:boolean;onDraft:(paper:PastPaperImport)=>void};
export function PastPaperAIImport({disabled,onDraft}:Props){
 const extract=useServerFn(extractPastPaper);
 const test=useServerFn(testPastPaperProviders);
 const [testing,setTesting]=useState(false),[testResults,setTestResults]=useState<{provider:string;ok:boolean;model:string;detail:string;ms:number}[]>([]),[used,setUsed]=useState("");
 async function check(){setTesting(true);setError("");setTestResults([]);try{setTestResults(await test());}catch(e){setError(e instanceof Error?e.message:"Connection test failed");}finally{setTesting(false);}}
 const [file,setFile]=useState<File|null>(null),[year,setYear]=useState("2025"),[region,setRegion]=useState(""),[code,setCode]=useState(""),[source,setSource]=useState(""),[kind,setKind]=useState<"matriculation"|"official_sample"|"school_mock">("matriculation");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[warnings,setWarnings]=useState<string[]>([]),[draft,setDraft]=useState<PastPaperImport|null>(null);
 function reset(){setDraft(null);setWarnings([]);setError("");}
 async function run(){
  if(!file||busy||disabled)return;
  reset();setBusy(true);
  try{
   if(file.size>4000000)throw new Error("Maximum file size is 4 MB.");
   const bytes=new Uint8Array(await file.arrayBuffer());let binary="";
   for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
   const mime=file.type||(/\.docx$/i.test(file.name)?"application/vnd.openxmlformats-officedocument.wordprocessingml.document":/\.pdf$/i.test(file.name)?"application/pdf":/\.png$/i.test(file.name)?"image/png":/\.webp$/i.test(file.name)?"image/webp":"image/jpeg");
   const data=extractionInput.parse({mime,base64:btoa(binary),year:Number(year),region,paperCode:code,sourceReference:source,paperType:kind});
   const r=await extract({data});setDraft(r.paper);setWarnings(r.warnings);setUsed(r.provider+" · "+r.model+(r.attempts.length?" | "+r.attempts.join(" | "):""));
  }catch(e){setError(e instanceof Error?e.message:"Extraction failed.");}finally{setBusy(false);}
 }
 const locked=disabled||busy||testing;
 return <section className="rounded-2xl border bg-card p-5 space-y-3">
 <h2 className="font-semibold">AI Past Paper Import</h2><p className="text-sm text-muted-foreground">PDF, PNG, JPEG, WebP or DOCX · up to 4 MB. Gemini → OpenRouter Free → Kilo Free (eligible formats). Runtime quota applies. Only upload documents you may share with these providers; no student personal data. Only creates an unsaved draft.</p>
 <Button variant="outline" disabled={locked} onClick={()=>void check()}>{testing?"Testing providers…":"Test AI connections"}</Button>
 {testResults.length>0&&<div className="rounded-lg border p-3 space-y-2">{testResults.map(r=><p key={r.provider} className="text-sm">{r.provider}: {r.ok?"PASS":"FAIL"} · {r.detail} · {r.ms} ms {r.model&&"· "+r.model}</p>)}<p className="text-xs text-muted-foreground">Text connectivity only; does not verify document support. Gemini test may use runtime quota.</p></div>}
 <fieldset disabled={locked} className="grid gap-3 sm:grid-cols-2">
 <label className="text-sm">Exam year<input className="block w-full rounded-lg border bg-background p-2" type="number" min={2024} max={2100} value={year} onChange={e=>{setYear(e.target.value);reset();}}/></label>
 <label className="text-sm">Region<input className="block w-full rounded-lg border bg-background p-2" value={region} onChange={e=>{setRegion(e.target.value);reset();}}/></label>
 <label className="text-sm">Paper code<input className="block w-full rounded-lg border bg-background p-2" value={code} onChange={e=>{setCode(e.target.value);reset();}}/></label>
 <label className="text-sm">Paper type<select className="block w-full rounded-lg border bg-background p-2" value={kind} onChange={e=>{setKind(e.target.value as typeof kind);reset();}}><option value="matriculation">Matriculation</option><option value="official_sample">Official sample</option><option value="school_mock">School mock</option></select></label>
 <label className="text-sm sm:col-span-2">Original source reference<input className="block w-full rounded-lg border bg-background p-2" value={source} onChange={e=>{setSource(e.target.value);reset();}}/></label>
 <label className="text-sm sm:col-span-2">Document<input className="block w-full" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.docx" onChange={e=>{setFile(e.target.files?.[0]??null);reset();}}/></label>
 </fieldset><Button disabled={locked||!file||!region.trim()||!code.trim()||!source.trim()} onClick={()=>void run()}>{busy?"Extracting questions…":"Extract questions"}</Button>
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 {draft&&<div className="rounded-lg border p-3 space-y-2"><p className="text-xs break-words">{used}</p><p>{draft.sections.length} sections · {draft.sections.reduce((n,s)=>n+s.questions.length,0)} questions extracted.</p><p className="text-sm">Always compare every question with the original. AI can miss content. Missing answers must be supplied manually.</p>{warnings.length>0&&<ul className="list-disc pl-5 text-sm">{warnings.map((w,i)=><li key={i}>{w}</li>)}</ul>}<Button variant="outline" disabled={locked} onClick={()=>{if(window.confirm("Replace current unsaved editor contents with extracted draft?")){onDraft(draft);setDraft(null);}}}>Use extracted draft</Button></div>}
 </section>;
}
