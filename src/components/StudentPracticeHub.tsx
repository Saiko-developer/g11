import {UnitExamPractice} from "@/components/grade12/UnitExamPractice";
import type {StudentPracticeItem} from "@/lib/student-practice-bank";
import {useEffect,useState,type ReactNode} from "react";
import {ArrowLeft,ChevronRight} from "lucide-react";
import {Button} from "@/components/ui/button";
import {ExamWrittenAnswer} from "@/components/grade12/ExamWrittenAnswer";
import {ExamChoiceRow} from "@/components/grade12/ExamPaperControls";
import {studentPracticeItems} from "@/lib/student-practice-bank";
import {isAnswerMatch} from "@/lib/answerMatch";
import {useAuth} from "@/components/AuthGate";
import {putLearning,getLearning} from "@/lib/offline-learning";
import type {PracticeSkill} from "@/lib/practice";
const skills:PracticeSkill[]=["reading","grammar","vocabulary","writing","listening","speaking"];
const units=Array.from({length:12},(_,i)=>i+1);
export function StudentPracticeHub({grade,exam,initialTab="unit"}:{grade:10|11|12;exam:ReactNode;initialTab?:"unit"|"section"|"exam"}){
 const [browse,setBrowse]=useState<"unit"|"section"|"exam">(initialTab);
 const [section,setSection]=useState<PracticeSkill|null>(null);
 const [active,setActive]=useState<{unit:number;skill:PracticeSkill}|null>(null);
 return <section className="space-y-3">
 <div role="group" aria-label="Practice category" className="grid grid-cols-3 gap-1 rounded-lg border bg-card p-1">{(["unit","section","exam"] as const).map(v=><Button key={v} size="sm" aria-pressed={browse===v} variant={browse===v?"default":"ghost"} className="min-w-0 px-1" onClick={()=>{if(browse!==v){setBrowse(v);setSection(null);setActive(null);}}}>{v==="unit"?"By Unit":v==="section"?"By Section":"Exam Practice"}</Button>)}</div>
 {browse==="exam"?exam:active&&browse==="unit"&&grade===12?<UnitExamPractice key={active.unit+":"+active.skill} {...active} onBack={()=>setActive(null)} renderTextbook={(items,id,onExit)=><PracticeSession key={id} grade={12} {...active} providedItems={items} groupId={id} onBack={onExit}/>}/>:active?<PracticeSession key={grade+":"+active.unit+":"+active.skill} grade={grade} {...active} onBack={()=>setActive(null)}/>:<>
 {browse==="unit"?<div className="grid gap-2 sm:grid-cols-2">{units.map(unit=><div key={unit} className="space-y-2 rounded-xl border bg-card p-3"><h3 className="font-semibold">Unit {unit}</h3><div className="grid grid-cols-2 gap-1">{skills.map(skill=><button key={skill} type="button" onClick={()=>setActive({unit,skill})} className="rounded-md border p-2 text-left text-sm capitalize hover:border-primary">{skill}</button>)}</div></div>)}</div>:section?<><Button variant="ghost" size="sm" onClick={()=>setSection(null)}><ArrowLeft className="size-4"/> All sections</Button><h3 className="font-semibold capitalize">{section}</h3><div className="grid gap-2 sm:grid-cols-2">{units.map(unit=><button type="button" key={unit} className="flex items-center justify-between rounded-xl border bg-card p-4 text-sm" onClick={()=>setActive({unit,skill:section})}>Unit {unit}<ChevronRight className="size-4"/></button>)}</div></>:<div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{skills.map(skill=><button type="button" key={skill} className="flex items-center justify-between rounded-xl border bg-card p-4 text-left font-semibold capitalize" onClick={()=>setSection(skill)}>{skill}<ChevronRight className="size-4"/></button>)}</div>}
 </>}</section>;
}
function PracticeSession({grade,unit,skill,onBack,providedItems,groupId}:{grade:10|11|12;unit:number;skill:PracticeSkill;onBack:()=>void;providedItems?:StudentPracticeItem[];groupId?:string}){
 const {account}=useAuth();const uid=account?.id;const [items]=useState(()=>providedItems??studentPracticeItems(grade,unit,skill));const key="student-practice:v1:"+grade+":"+unit+":"+skill+(groupId?":group:"+groupId:"");
 const [answers,setAnswers]=useState<Record<string,string>>({});const [checked,setChecked]=useState<Record<string,boolean>>({});const [layout,setLayout]=useState<"single"|"all">("single");const [index,setIndex]=useState(0);const [ready,setReady]=useState(!uid);
 useEffect(()=>{if(!uid){setReady(true);return;}let live=true;void getLearning<{answers:Record<string,string>;checked:Record<string,boolean>;index:number;layout:"single"|"all"}>(uid,"draft",key).then(v=>{if(live&&v){setAnswers(v.answers??{});setChecked(v.checked??{});setIndex(Math.max(0,Math.min(items.length-1,v.index||0)));setLayout(v.layout==="all"?"all":"single");}}).catch(()=>{}).finally(()=>{if(live)setReady(true);});return()=>{live=false;};},[uid,key,items.length]);
 useEffect(()=>{if(uid&&ready)void putLearning(uid,"draft",key,{answers,checked,index,layout}).catch(()=>{});},[uid,ready,key,answers,checked,index,layout]);
 const matches=(q:typeof items[number])=>[q.answer,...(q.alternatives??[])].some(a=>isAnswerMatch(answers[q.id]??"",a));
 const check=(q:typeof items[number])=>{if(checked[q.id]||!answers[q.id]?.trim())return;setChecked(old=>({...old,[q.id]:true}));if(uid&&!q.reviewOnly)void putLearning(uid,"attempt",JSON.stringify([grade,unit,skill,key,q.id]),{grade,unit,skill,scope:key,question:q.id,answer:answers[q.id],correct:matches(q)},true).catch(()=>{});};
 const done=items.filter(q=>checked[q.id]).length;
 return <div className="space-y-3"><Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft className="size-4"/> Back to practice</Button><h2 className="text-xl font-bold capitalize">Unit {unit} · {skill}</h2>
 {!ready?<p>Restoring practice…</p>:!items.length?<p className="rounded-xl border bg-card p-4 text-sm">No standalone practice questions with sufficient source material are available for this section yet. More exercises will be added after source review.</p>:<>
 <div className="flex justify-between text-xs text-muted-foreground"><span>{done}/{items.length} checked</span><span>{Math.round(done/items.length*100)}%</span></div><progress className="h-2 w-full" value={done} max={items.length}/>
 <div className="grid grid-cols-2 gap-2">{(["single","all"] as const).map(m=><Button key={m} variant={layout===m?"default":"outline"} size="sm" onClick={()=>setLayout(m)}>{m==="single"?"One by one":"All at once"}</Button>)}</div>
 {(layout==="single"?items.slice(index,index+1):items).map((q,i,visible)=><article key={q.id} className="space-y-3 rounded-xl border bg-card p-4">{q.context&&(i===0||visible[i-1].context!==q.context)&&<details open className="rounded-md bg-muted/40 p-3"><summary className="cursor-pointer text-sm font-semibold">Reference passage</summary><p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{q.context}</p></details>}<p className="text-sm text-muted-foreground">{q.instruction}</p><p className="whitespace-pre-wrap font-medium">{q.text}</p>{q.options?.length?<ExamChoiceRow options={q.options} value={answers[q.id]??""} disabled={checked[q.id]} onChange={v=>setAnswers(a=>({...a,[q.id]:v}))}/>:<ExamWrittenAnswer value={answers[q.id]??""} disabled={checked[q.id]} rows={skill==="writing"?8:2} onChange={v=>setAnswers(a=>({...a,[q.id]:v}))}/>}
 {checked[q.id]?<div className="rounded-md border p-3 text-sm"><p className="font-semibold">{q.reviewOnly?"Saved for self-review":matches(q)?"Matched":"Compare with suggested answer"}</p>{q.answer&&<p className="whitespace-pre-wrap">{q.answer}</p>}</div>:<Button size="sm" disabled={!answers[q.id]?.trim()} onClick={()=>check(q)}>{q.reviewOnly?"Finish answer":"Check answer"}</Button>}</article>)}
 {layout==="single"?<div className="flex justify-between"><Button variant="outline" disabled={index===0} onClick={()=>setIndex(i=>i-1)}>Previous</Button><Button disabled={index===items.length-1} onClick={()=>setIndex(i=>i+1)}>Next</Button></div>:<Button onClick={()=>items.forEach(check)} disabled={!items.some(q=>!checked[q.id]&&answers[q.id]?.trim())}>Check all answers</Button>}
 {done===items.length&&<Button variant="outline" onClick={()=>{setAnswers({});setChecked({});setIndex(0);}}>Practise again</Button>}
 </>}</div>;
}
