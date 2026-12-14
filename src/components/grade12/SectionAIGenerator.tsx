import {rememberExam} from "@/lib/offline-exams";
import {useOnline} from "@/components/Offline";
import {isExamPaperId} from "@/lib/saved-exams";
import {useState,useRef} from "react";
import {Button} from "@/components/ui/button";
import {useAuth} from "@/components/AuthGate";
import {grade12Units} from "@/data/grade12/syllabus";
import {EXAM_GRAMMAR_TOPICS} from "@/lib/examGrammarTopics";
import {examPracticeItems} from "@/lib/past-papers/exam-practice";
import type {TopicItem} from "@/lib/past-papers/topic-bank";
import type {MockExamPaper} from "@/lib/mockExam";
export function SectionAIGenerator({section,onReady,initialTopic="mixed",initialUnit="all",lockedUnit=false,reuse=false}:{section:string;lockedUnit?:boolean;reuse?:boolean;initialTopic?:string;initialUnit?:string;onReady:(items:TopicItem[],paperId?:string)=>void}){
 const {session}=useAuth();const online=useOnline();const [unit,setUnit]=useState(initialUnit),[topic,setTopic]=useState(initialTopic),[count,setCount]=useState(10),[busy,setBusy]=useState(false),[error,setError]=useState("");const lock=useRef(false);
 const parent=section.split("-")[0];
 async function generate(){if(!session||!navigator.onLine||lock.current)return;lock.current=true;setBusy(true);setError("");try{
 const units=unit==="all"?grade12Units.map(u=>u.number):[Number(unit)];
 const r=await fetch("/api/mock-exam",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({grade:12,unit:units[0],units,sections:[parent],count,fresh:!reuse,practiceSection:section,...(parent==="III"&&topic!=="mixed"?{practiceTopic:topic}:{})})});
 const d=await r.json() as {paper?:MockExamPaper;paperId?:string;createdAt?:string;error?:string};if(!r.ok||!d.paper)throw Error(d.error??"Generation failed");
 const items=examPracticeItems(d.paper,section);if(!items.length)throw Error("No usable questions returned.");if(isExamPaperId(d.paperId))await rememberExam(session.user.id,d.paperId,d.paper,d.createdAt).catch(()=>{});onReady(items,d.paperId);
 }catch(e){setError(e instanceof Error?e.message:"Generation failed");}finally{lock.current=false;setBusy(false);}}
 return <div className="rounded-xl border bg-card p-4 space-y-3"><h3 className="font-semibold">Generate exam-format practice</h3>
 {parent==="III"?<label className="block text-sm">Grammar topic<select value={topic} onChange={e=>setTopic(e.target.value)} disabled={busy} className="mt-1 w-full rounded-lg border bg-background p-2"><option value="mixed">Mixed Grade 10–12 grammar</option>{EXAM_GRAMMAR_TOPICS.map(t=><option key={t}>{t}</option>)}</select></label>:<label className="block text-sm">Grade 12 textbook coverage<select value={unit} onChange={e=>setUnit(e.target.value)} disabled={busy||lockedUnit} className="mt-1 w-full rounded-lg border bg-background p-2"><option value="all">All units</option>{grade12Units.map(u=><option key={u.number} value={u.number}>Unit {u.number} · {u.title}</option>)}</select></label>}
 {["I","II","III"].includes(parent)&&<label className="block text-sm">Questions<select value={count} onChange={e=>setCount(Number(e.target.value))} disabled={busy} className="mt-1 w-full rounded-lg border bg-background p-2"><option value={5}>5</option><option value={10}>10</option></select></label>}
 <p className="text-xs text-muted-foreground">Exam standard. Uses your existing exam generation allowance; {reuse?"A recent matching set may be reused.":"Each generation requests a fresh set."} Generated answers are suggested, not official keys.</p>
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<Button disabled={busy||!session||!online} onClick={()=>void generate()}>{busy?"Generating…":"Generate practice"}</Button>{!session&&<p>Sign in to generate.</p>}</div>;
}
