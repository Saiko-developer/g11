import {UnitExamPractice} from "@/components/grade12/UnitExamPractice";
import type {StudentPracticeItem} from "@/lib/student-practice-bank";
import {useEffect,useState,type ReactNode} from "react";
import {ArrowLeft,CheckCircle2} from "lucide-react";
import {Button} from "@/components/ui/button";
import {ExamWrittenAnswer} from "@/components/grade12/ExamWrittenAnswer";
import {ExamChoiceRow} from "@/components/grade12/ExamPaperControls";
import {studentPracticeItems} from "@/lib/student-practice-bank";
import {isAnswerMatch} from "@/lib/answerMatch";
import {useAuth} from "@/components/AuthGate";
import {putLearning,getLearning} from "@/lib/offline-learning";
import {useLearningRecords} from "@/lib/use-learning";
import {completedRevisionUnits,revisionPool,selectRevisionQuestions,revisionSkills,type RevisionQuestion} from "@/lib/mixed-unit-revision";
import type {PracticeSkill} from "@/lib/practice";
const skills:PracticeSkill[]=["reading","grammar","vocabulary","writing","listening","speaking"];
const units=Array.from({length:12},(_,i)=>i+1);
export function StudentPracticeHub({grade,exam,initialTab="unit"}:{grade:10|11|12;exam:ReactNode;initialTab?:"unit"|"section"|"exam"}){
 const [browse,setBrowse]=useState<"unit"|"section"|"exam">(initialTab);
 
 const [active,setActive]=useState<{unit:number;skill:PracticeSkill}|null>(null);
 return <section className="space-y-3">
 <div role="group" aria-label="Practice category" className="grid grid-cols-3 gap-1 rounded-lg border bg-card p-1">{(["unit","section","exam"] as const).map(v=><Button key={v} size="sm" aria-pressed={browse===v} variant={browse===v?"default":"ghost"} className="min-w-0 px-1" onClick={()=>{if(browse!==v){setBrowse(v);setActive(null);}}}>{v==="unit"?"By Unit":v==="section"?"Mixed Units":"Exam Practice"}</Button>)}</div>
 {browse==="exam"?exam:browse==="section"?<MixedUnits key={grade} grade={grade}/>:active&&grade===12?<UnitExamPractice key={active.unit+":"+active.skill} {...active} onBack={()=>setActive(null)} renderTextbook={(items,id,onExit)=><PracticeSession key={id} grade={12} {...active} providedItems={items} groupId={id} onBack={onExit}/>}/>:active?<PracticeSession key={grade+":"+active.unit+":"+active.skill} grade={grade} {...active} onBack={()=>setActive(null)}/>:<>
 <div className="grid gap-2 sm:grid-cols-2">{units.map(unit=><div key={unit} className="space-y-2 rounded-xl border bg-card p-3"><h3 className="font-semibold">Unit {unit}</h3><div className="grid grid-cols-2 gap-1">{skills.map(skill=><button key={skill} type="button" onClick={()=>setActive({unit,skill})} className="rounded-md border p-2 text-left text-sm capitalize hover:border-primary">{skill}</button>)}</div></div>)}</div>
 </>}</section>;
}
function PracticeSession({grade,unit,skill,onBack,providedItems,groupId,revision}:{grade:10|11|12;unit:number;skill:PracticeSkill;onBack:()=>void;providedItems?:StudentPracticeItem[];groupId?:string;revision?:RevisionQuestion[]}){
 const {account}=useAuth();const uid=account?.id;const [items]=useState(()=>providedItems??studentPracticeItems(grade,unit,skill));const key="student-practice:v1:"+grade+":"+unit+":"+skill+(groupId?":group:"+groupId:"");const sources=new Map(revision?.map(q=>[q.item.id,q]));
 const [answers,setAnswers]=useState<Record<string,string>>({});const [checked,setChecked]=useState<Record<string,boolean>>({});const [layout,setLayout]=useState<"single"|"all">("single");const [index,setIndex]=useState(0);const [ready,setReady]=useState(!uid);
 useEffect(()=>{if(!uid){setReady(true);return;}let live=true;void getLearning<{answers:Record<string,string>;checked:Record<string,boolean>;index:number;layout:"single"|"all"}>(uid,"draft",key).then(v=>{if(live&&v){setAnswers(v.answers??{});setChecked(v.checked??{});setIndex(Math.max(0,Math.min(items.length-1,v.index||0)));setLayout(v.layout==="all"?"all":"single");}}).catch(()=>{}).finally(()=>{if(live)setReady(true);});return()=>{live=false;};},[uid,key,items.length]);
 useEffect(()=>{if(uid&&ready)void putLearning(uid,"draft",key,{answers,checked,index,layout}).catch(()=>{});},[uid,ready,key,answers,checked,index,layout]);
 const matches=(q:typeof items[number])=>[q.answer,...(q.alternatives??[])].some(a=>isAnswerMatch(answers[q.id]??"",a));
 const check=(q:typeof items[number])=>{if(checked[q.id]||!answers[q.id]?.trim())return;setChecked(old=>({...old,[q.id]:true}));if(uid&&!q.reviewOnly)void putLearning(uid,"attempt",JSON.stringify([grade,sources.get(q.id)?.unit??unit,sources.get(q.id)?.skill??skill,key,q.id]),{grade,unit:sources.get(q.id)?.unit??unit,skill:sources.get(q.id)?.skill??skill,scope:key,question:q.id,answer:answers[q.id],correct:matches(q)},true).catch(()=>{});};
 const done=items.filter(q=>checked[q.id]).length;
 return <div className="space-y-3"><Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft className="size-4"/> Back to practice</Button><h2 className="text-xl font-bold capitalize">{revision?"Mixed Units Revision":"Unit "+unit+" · "+skill}</h2>
 {!ready?<p>Restoring practice…</p>:!items.length?<p className="rounded-xl border bg-card p-4 text-sm">No standalone practice questions with sufficient source material are available for this section yet. More exercises will be added after source review.</p>:<>
 <div className="flex justify-between text-xs text-muted-foreground"><span>{done}/{items.length} checked</span><span>{Math.round(done/items.length*100)}%</span></div><progress className="h-2 w-full" value={done} max={items.length}/>
 <div className="grid grid-cols-2 gap-2">{(["single","all"] as const).map(m=><Button key={m} variant={layout===m?"default":"outline"} size="sm" onClick={()=>setLayout(m)}>{m==="single"?"One by one":"All at once"}</Button>)}</div>
 {(layout==="single"?items.slice(index,index+1):items).map((q,i,visible)=><article key={q.id} className="space-y-3 rounded-xl border bg-card p-4">{q.context&&(i===0||visible[i-1].context!==q.context)&&<details open className="rounded-md bg-muted/40 p-3"><summary className="cursor-pointer text-sm font-semibold">Reference passage</summary><p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{q.context}</p></details>}{revision&&<p className="text-xs font-semibold text-primary">Unit {sources.get(q.id)?.unit} · {sources.get(q.id)?.skill}</p>}<p className="text-sm text-muted-foreground">{q.instruction}</p><p className="whitespace-pre-wrap font-medium">{q.text}</p>{q.options?.length?<ExamChoiceRow options={q.options} value={answers[q.id]??""} disabled={checked[q.id]} onChange={v=>setAnswers(a=>({...a,[q.id]:v}))}/>:<ExamWrittenAnswer value={answers[q.id]??""} disabled={checked[q.id]} rows={(sources.get(q.id)?.skill??skill)==="writing"?8:2} onChange={v=>setAnswers(a=>({...a,[q.id]:v}))}/>}
 {checked[q.id]?<div className="rounded-md border p-3 text-sm"><p className="font-semibold">{q.reviewOnly?"Saved for self-review":matches(q)?"Matched":"Compare with suggested answer"}</p>{q.answer&&<p className="whitespace-pre-wrap">{q.answer}</p>}</div>:<Button size="sm" disabled={!answers[q.id]?.trim()} onClick={()=>check(q)}>{q.reviewOnly?"Finish answer":"Check answer"}</Button>}</article>)}
 {layout==="single"?<div className="flex justify-between"><Button variant="outline" disabled={index===0} onClick={()=>setIndex(i=>i-1)}>Previous</Button><Button disabled={index===items.length-1} onClick={()=>setIndex(i=>i+1)}>Next</Button></div>:<Button onClick={()=>items.forEach(check)} disabled={!items.some(q=>!checked[q.id]&&answers[q.id]?.trim())}>Check all answers</Button>}
 {done===items.length&&<Button variant="outline" onClick={()=>{setAnswers({});setChecked({});setIndex(0);}}>Practise again</Button>}
 </>}</div>;
}

function MixedUnits({grade}:{grade:10|11|12}){
 const {account}=useAuth(),uid=account?.id;
 const drafts=useLearningRecords<unknown>(uid,"draft"),attempts=useLearningRecords<unknown>(uid,"attempt"),completions=useLearningRecords<unknown>(uid,"completion");
 const [unitMode,setUnitMode]=useState<"finished"|"any">("finished");
 const [selected,setSelected]=useState<number[]|null>(null),[focus,setFocus]=useState<PracticeSkill|"all">("all"),[count,setCount]=useState("20"),[round,setRound]=useState<{id:string;questions:RevisionQuestion[]}|null>(null);
 const finished=completedRevisionUnits(grade,drafts.records,attempts.records,completions.records);
 const eligible=unitMode==="finished"?finished:units;
 const chosen=selected===null?eligible:selected.filter(u=>eligible.includes(u));
 const pool=revisionPool(grade,chosen,focus,drafts.records);
 const ready=drafts.ready&&attempts.ready&&completions.ready;
 const failed=drafts.error||attempts.error||completions.error;
 if(round)return <PracticeSession key={round.id} grade={grade} unit={0} skill={focus==="all"?"reading":focus} providedItems={round.questions.map(q=>q.item)} revision={round.questions} groupId={round.id} onBack={()=>setRound(null)}/>;
 return <section className="space-y-4"><div><h2 className="text-xl font-semibold">Mixed Units</h2><p className="text-sm text-muted-foreground">Choose completed units for revision, or mix any units for flexible practice.</p></div>
 <div role="group" aria-label="Unit selection mode" className="grid grid-cols-2 gap-1 rounded-lg border bg-card p-1">{(["finished","any"] as const).map(mode=><Button key={mode} size="sm" aria-pressed={unitMode===mode} variant={unitMode===mode?"default":"ghost"} onClick={()=>{if(unitMode!==mode){setUnitMode(mode);setSelected(null);}}}>{mode==="finished"?"Finished Units":"Any Unit"}</Button>)}</div>
 {unitMode==="finished"&&!uid?<p>Sign in to load your completed units, or choose Any Unit.</p>:unitMode==="finished"&&failed?<p role="alert">Could not load your learning progress. You can still choose Any Unit.</p>:unitMode==="finished"&&!ready?<p>Loading learning progress…</p>:!eligible.length?<p className="rounded-xl border bg-card p-4 text-sm">No completed units recorded yet. Choose Any Unit to practise now, or finish a unit in Today or Learn.</p>:<>
 <div className="space-y-2"><div className="flex items-center justify-between"><h3 className="font-semibold">{unitMode==="finished"?"Completed units":"Choose units"}</h3><Button size="sm" variant="ghost" onClick={()=>setSelected(chosen.length===eligible.length?[]:null)}>{chosen.length===eligible.length?"Clear all":"Select all"}</Button></div><div className="grid gap-2 sm:grid-cols-2">{eligible.map(u=><label key={u} className="flex cursor-pointer items-center gap-2 rounded-xl border bg-card p-3"><input type="checkbox" checked={chosen.includes(u)} onChange={e=>setSelected(e.target.checked?[...chosen,u]:chosen.filter(n=>n!==u))}/><span className="flex-1 font-medium">Unit {u}</span>{finished.includes(u)&&<span className="flex items-center gap-1 text-xs text-muted-foreground"><CheckCircle2 className="size-4 text-primary"/> Finished</span>}</label>)}</div></div>
 <div className="space-y-2"><h3 className="font-semibold">Practice focus</h3><div className="flex flex-wrap gap-2">{(["all",...revisionSkills] as const).map(v=><Button size="sm" key={v} aria-pressed={focus===v} variant={focus===v?"default":"outline"} className="capitalize" onClick={()=>setFocus(v)}>{v==="all"?"All skills":v}</Button>)}</div></div>
 <div className="space-y-2"><h3 className="font-semibold">Number of questions</h3><div className="grid grid-cols-4 gap-2">{["10","20","30","all"].map(v=><Button key={v} size="sm" aria-pressed={count===v} variant={count===v?"default":"outline"} onClick={()=>setCount(v)}>{v==="all"?"All":v}</Button>)}</div></div>
 {unitMode==="any"&&uid&&!ready&&!failed&&<p className="text-xs text-muted-foreground">Loading saved questions and completion status…</p>}{unitMode==="any"&&failed&&<p role="alert" className="text-xs text-muted-foreground">Some saved questions or completion records could not load. Available textbook questions can still be used.</p>}
 <p className="text-sm text-muted-foreground">{chosen.length} units selected · {pool.length} questions available{pool.length&&count!=="all"&&pool.length<Number(count)?" · Only available questions will be used":""}</p>
 <Button className="w-full" disabled={!pool.length} onClick={()=>setRound({id:"mixed:"+crypto.randomUUID(),questions:selectRevisionQuestions(pool,count==="all"?pool.length:Number(count))})}>Start Mixed Practice</Button></>}
 </section>;
}
