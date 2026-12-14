import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useLearningRecords } from "@/lib/use-learning";
import { getLearning, putLearning } from "@/lib/offline-learning";
import { buildStudyPlan, studyBank, studyDay, studyEvidence, studyMatch, studyUnit, assessmentPool, type StudyTask, type StudyEvidence } from "@/lib/personal-learning-engine";
import type { Profile } from "@/lib/personal-study-profile";
import type { TopicItem } from "@/lib/past-papers/topic-bank";
import { textbookUnitNumbers } from "@/data/grade12/textbookUnits";
import { grade12SkillTopics } from "@/data/grade12/syllabus";

const bank=studyBank();
type Plan={type:"daily-study-plan";tasks:StudyTask[]};
function validPlan(value:unknown):value is Plan{
 const p=value as Plan|undefined;
 return p?.type==="daily-study-plan"&&Array.isArray(p.tasks)&&p.tasks.every(t=>t.unit>=1&&t.unit<=12&&["grammar","reading","vocabulary"].includes(t.skill)&&Array.isArray(t.questions)&&t.questions.length>=4&&t.questions.every(q=>bank.some(b=>b.id===q.id)));
}
export function Grade12Learning({uid,profile,view}:{uid:string;profile:Profile;view:"today"|"weekly"|"monthly"|"analysis"}){
 const records=useLearningRecords<unknown>(uid,"draft");
 const evidence=useMemo(()=>studyEvidence(records.records),[records.records]);
 const [day,setDay]=useState(studyDay),[active,setActive]=useState<StudyTask|null>(null),[error,setError]=useState("");
 useEffect(()=>{const timer=window.setInterval(()=>setDay(studyDay()),60000);return()=>window.clearInterval(timer);},[]);
 const key="daily-study-plan:v1:"+day;
 const stored=records.records.find(r=>r.id===key)?.data;
 const tasks=useMemo(()=>validPlan(stored)?stored.tasks:buildStudyPlan(profile,bank,evidence,day),[stored,profile,evidence,day]);
 useEffect(()=>{if(!records.ready||records.error||validPlan(stored)||!tasks.length)return;
  let live=true;void putLearning(uid,"draft",key,{type:"daily-study-plan",tasks} satisfies Plan,true).then(async()=>{if(!validPlan(await getLearning(uid,"draft",key)))throw Error("Plan not saved");}).catch(()=>{if(live)setError("Could not save today's plan. Try reopening My Study.");});return()=>{live=false;};
 },[uid,key,records.ready,records.error,stored,tasks]);
 const done=(t:StudyTask)=>t.questions.slice(1).every(q=>evidence.some(e=>e.session===t.id&&e.question===q.id));
 if(!records.ready)return <p role="status">Loading your learning history…</p>;
 if(records.error)return <p role="alert">Learning history unavailable. Your saved progress has not been replaced.</p>;
 if(view==="analysis")return <section className="space-y-3"><h3 className="font-semibold">Learning evidence</h3>{(["grammar","vocabulary","reading"] as const).map(skill=>{const rows=evidence.filter(e=>e.skill===skill&&!e.assisted);const unique=new Map(rows.map(e=>[e.question,e]));const matched=[...unique.values()].filter(e=>e.matched).length;return <article key={skill} className="rounded-xl border bg-card p-4"><h4 className="font-semibold capitalize">{skill}</h4><p className="text-sm">{unique.size?matched+" / "+unique.size+" independent answers matched":"Not assessed yet"}</p><p className="text-xs text-muted-foreground">Suggested-answer matching is evidence, not an official exam score or mastery certification.</p></article>;})}</section>;
 if(view==="weekly"||view==="monthly")return <StudyAssessment key={view+day} uid={uid} period={view} day={day} evidence={evidence} />;
 if(active)return <Session key={active.id} task={active} uid={uid} day={day} evidence={evidence} onExit={()=>setActive(null)}/>;
 return <section className="space-y-3"><header className="rounded-xl border bg-card p-4"><h3 className="text-lg font-semibold">Today's study plan</h3><p className="text-sm text-muted-foreground">{day} · {tasks.reduce((s,t)=>s+t.minutes,0)} min estimated · {tasks.filter(done).length}/{tasks.length} sessions checked</p></header>{error&&<p role="alert" className="text-destructive">{error}</p>}{tasks.map(t=><button key={t.id} type="button" onClick={()=>setActive(t)} className="flex w-full items-center justify-between gap-3 rounded-xl border bg-card p-4 text-left hover:border-primary"><span><span className="block text-xs text-muted-foreground capitalize">{t.skill} · Unit {t.unit}</span><span className="block font-semibold">{t.title}</span><span className="block text-sm text-muted-foreground">Teach · worked example · {t.questions.length-1} practice questions</span></span><span className="shrink-0 text-sm">{done(t)?"Reviewed":t.minutes+" min"}</span></button>)}{!tasks.length&&<p>No suitable reviewed questions found. Browse textbook lessons.</p>}<p className="text-xs text-muted-foreground">Initial release supports grammar, vocabulary and reading. Other skills remain available through Learn and Practice.</p></section>;
}
async function record(uid:string,e:StudyEvidence){
 const id="study-evidence:v1:"+crypto.randomUUID();
 await putLearning(uid,"draft",id,e,true);
 if(!await getLearning(uid,"draft",id))throw Error("Answer not saved");
}
function Session({task,uid,day,evidence,onExit}:{task:StudyTask;uid:string;day:string;evidence:StudyEvidence[];onExit:()=>void}){
 const [step,setStep]=useState<"teach"|"example"|"practice">("teach"),[idx,setIdx]=useState(0),[answer,setAnswer]=useState(""),[hint,setHint]=useState(false),[feedback,setFeedback]=useState<boolean|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const questions=task.questions.slice(1);
 const q=questions[idx];
 const example=task.questions[0];
 const existing=evidence.find(e=>e.session===task.id&&e.question===q?.id);
 async function check(){if(!q||!answer.trim()||busy)return;setBusy(true);setError("");const matched=studyMatch(q,answer);try{await record(uid,{type:"study-evidence",grade:12,day,session:task.id,question:q.id,skill:task.skill,unit:task.unit,matched,assisted:hint||idx===0,answer});setFeedback(matched);}catch{setError("Answer could not be saved. Retry.");}finally{setBusy(false);}}
 return <section className="space-y-3 rounded-xl border bg-card p-4"><Button variant="ghost" onClick={onExit}>Back to My Study</Button><h3 className="text-xl font-semibold">{task.title}</h3><p className="text-sm text-muted-foreground">Grade 12 · Unit {task.unit} · {step==="teach"?"Learn":step==="example"?"Worked example":"Practice"}</p>
 {step==="teach"?<div className="space-y-3"><p>Study the existing textbook lesson before answering questions.</p><Link to="/class" search={{start:true,grade:12,unit:task.unit,skill:task.skill}} target="_blank" rel="noopener noreferrer" className="block rounded-lg border p-3 font-semibold text-primary">Open Saya Owl classroom</Link><Link to="/grade-12" search={{area:"lessons",skill:task.skill,unit:textbookUnitNumbers.find(n=>n===task.unit)}} target="_blank" rel="noopener noreferrer" className="block rounded-lg border p-3 text-primary">Open textbook · {grade12SkillTopics[task.unit][task.skill]}</Link><p className="text-xs text-muted-foreground">Return here after studying. Opening a lesson is not recorded as mastery.</p><Button onClick={()=>setStep("example")}>Review worked example</Button></div>:step==="example"?<div className="space-y-3"><Question q={example}/><div className="rounded-lg bg-muted p-3"><p className="font-semibold">Suggested answer</p><p>{example.answer}</p><p className="text-sm">{example.hint||"Compare the question with the answer. Identify the required change or information before practising independently."}</p></div><Button onClick={()=>setStep("practice")}>Start guided practice</Button></div>:<><p className="text-sm font-medium">{idx===0?"Guided practice":"Independent practice"} · {idx+1}/{questions.length}</p><Question q={q}/>{existing?<div className="rounded-lg bg-muted p-3"><p>Previously checked: {existing.answer}</p><p>{existing.matched?"Matched":"Compare your answer"}</p><p>{q.answer}</p></div>:<><textarea aria-label="Your answer" className="w-full rounded-lg border bg-background p-3" rows={3} value={answer} disabled={feedback!==null||busy} onChange={e=>setAnswer(e.target.value)}/>{idx===0&&<Button variant="outline" onClick={()=>setHint(true)}>Show guidance</Button>}{hint&&<p className="text-sm">{q.hint||q.instruction}</p>}{feedback===null?<Button disabled={!answer.trim()||busy} onClick={()=>void check()}>Check answer</Button>:<div className="rounded-lg bg-muted p-3"><p>{feedback?"Matched":"Compare your answer"}</p><p>{q.answer}</p><p className="text-sm">{q.hint||"Review the worked example. A different valid answer may require teacher review."}</p></div>}</>}{error&&<p role="alert">{error}</p>}<div className="flex justify-between"><Button variant="outline" disabled={!idx||busy} onClick={()=>{setIdx(i=>i-1);setAnswer("");setHint(false);setFeedback(null);}}>Previous</Button><Button disabled={(!existing&&feedback===null)||busy} onClick={()=>{if(idx===questions.length-1)onExit();else{setIdx(i=>i+1);setAnswer("");setHint(false);setFeedback(null);}}}>{idx===questions.length-1?"Return to plan":"Next question"}</Button></div></>}
 </section>;
}
function Question({q}:{q:TopicItem}){return <div className="space-y-2"><p className="text-xs text-muted-foreground">{q.source}</p><p className="text-sm">{q.instruction}</p>{q.context&&<details><summary>Reference passage / example</summary><p className="whitespace-pre-wrap">{q.context}</p></details>}<p className="font-medium whitespace-pre-wrap">{q.text}</p></div>;}
function StudyAssessment({uid,period,day,evidence}:{uid:string;period:"weekly"|"monthly";day:string;evidence:StudyEvidence[]}){
 const days=period==="weekly"?7:30;
 const first=[...evidence].sort((a,b)=>a.day.localeCompare(b.day))[0]?.day;
 const elapsed=first?Math.floor((Date.parse(day)-Date.parse(first))/86400000):0;
 const cycle=Math.max(0,Math.floor((elapsed+1)/days)-1);
 const start=first?new Date(Date.parse(first)+cycle*days*86400000).toISOString().slice(0,10):day;
 const end=new Date(Date.parse(start)+(days-1)*86400000).toISOString().slice(0,10);
 const pool=assessmentPool(bank,evidence,period==="monthly"?(first??start):start,end);
 const id=period+":"+start;
 const records=useLearningRecords<unknown>(uid,"draft");
 const saved=records.records.find(r=>r.id==="study-assessment:"+id)?.data as {items?:string[];answers?:Record<string,string>;matched?:number}|undefined;
 const [items,setItems]=useState<TopicItem[]>([]),[answers,setAnswers]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[error,setError]=useState("");
 if(!records.ready)return <p>Loading assessments…</p>;
 if(saved&&typeof saved.matched==="number")return <div className="rounded-xl border p-4"><h3 className="font-semibold">{period} assessment</h3><p>{saved.matched}/{saved.items?.length??0} matched suggested answers</p><p className="text-sm">This is a learned-content checkpoint, not an official full examination.</p></div>;
 if(elapsed<days-1)return <div className="rounded-xl border p-4"><h3 className="font-semibold capitalize">{period} assessment</h3><p>Available after {days} calendar days from your first recorded learning activity. Day {first?elapsed+1:0} of {days}.</p></div>;
 if(!items.length)return <div className="rounded-xl border p-4 space-y-2"><h3 className="font-semibold capitalize">{period} assessment</h3><p>{pool.length} unused questions from previously practised units and skills.</p><Button disabled={pool.length<5} onClick={()=>setItems(pool.slice(0,period==="weekly"?10:20))}>Start learned-content checkpoint</Button>{pool.length<5&&<p>Not enough unused reviewed questions yet.</p>}</div>;
 async function submit(){setBusy(true);setError("");try{const matched=items.filter(q=>studyMatch(q,answers[q.id]??"")).length;for(const q of items){await record(uid,{type:"study-evidence",grade:12,day,session:"assessment:"+id,question:q.id,skill:q.category as StudyEvidence["skill"],unit:studyUnit(q),matched:studyMatch(q,answers[q.id]??""),assisted:false,answer:answers[q.id]??""});}await putLearning(uid,"draft","study-assessment:"+id,{items:items.map(q=>q.id),answers,matched},true);if(!await getLearning(uid,"draft","study-assessment:"+id))throw Error("Not saved");}catch{setError("Could not save assessment.");}finally{setBusy(false);}}
 return <section className="space-y-3"><h3 className="font-semibold capitalize">{period} learned-content checkpoint</h3>{items.map(q=><article key={q.id} className="rounded-xl border p-3 space-y-2"><Question q={q}/><textarea aria-label="Answer" className="w-full rounded border bg-background p-2" value={answers[q.id]??""} onChange={e=>setAnswers(a=>({...a,[q.id]:e.target.value}))}/></article>)}{error&&<p role="alert">{error}</p>}<Button disabled={busy||items.some(q=>!answers[q.id]?.trim())} onClick={()=>void submit()}>Submit checkpoint</Button></section>;
}
