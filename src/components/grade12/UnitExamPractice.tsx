import {useState,type ReactNode} from "react";
import {useAuth} from "@/components/AuthGate";
import {useLearningRecords} from "@/lib/use-learning";
import type {TodayExamSaved} from "@/lib/today-exam-preparation";
import {ExamSet} from "./RelatedExamLearning";
import {unitExamSections,grade12UnitGroups} from "@/lib/unit-exam-practice";
import {practiceCategories,questionCategory} from "@/lib/past-papers/student-ui";
import {grade12Units} from "@/data/grade12/syllabus";
import {Button} from "@/components/ui/button";
import {ArrowLeft} from "lucide-react";
import {useServerFn} from "@tanstack/react-start";
import {useQuery} from "@tanstack/react-query";
import {listPublishedPastPapers,openPublishedPastPaper} from "@/lib/past-papers/student.functions";
import {learningRead} from "@/lib/offline-learning";
import {PastPaperPractice} from "./PastPaperPractice";
import type {PracticeSkill} from "@/lib/practice";
import type {StudentPracticeItem} from "@/lib/student-practice-bank";
const noCoach=()=>{};
const label=(id:string)=>practiceCategories.find(c=>c.id===id)?.label??id;
export function UnitExamPractice({unit,skill,onBack,renderTextbook}:{unit:number;skill:PracticeSkill;onBack:()=>void;renderTextbook:(items:StudentPracticeItem[],id:string,onExit:()=>void)=>ReactNode}){
 const {account}=useAuth();const uid=account?.id;
 const {records,ready,error}=useLearningRecords<TodayExamSaved>(uid,"draft");
 const related=unitExamSections[skill];
 const groups=grade12UnitGroups(unit,skill);
 const saved=records.filter(r=>r.id.startsWith("today-exam:v1:")&&r.data?.unit===unit&&related.includes(r.data.section??"")&&Array.isArray(r.data.items)&&r.data.items.length);
 const [active,setActive]=useState<string|null>(null),[group,setGroup]=useState<string|null>(null),[past,setPast]=useState(false);
 const current=saved.find(r=>r.id===active),selected=groups.find(g=>g.id===group);
 if(current&&uid){const section=current.data.section!;const taskId=current.id.slice("today-exam:v1:".length).split(":"+section+(current.id.includes(":archive:")?":archive:":""))[0];return <div className="space-y-3"><Button variant="ghost" onClick={()=>setActive(null)}><ArrowLeft className="size-4"/> Back to unit practice</Button><ExamSet key={uid+":"+current.id} uid={uid} unit={unit} taskId={taskId} section={section} savedKey={current.id} autoPrepare={false} onBack={()=>setActive(null)} onCoach={noCoach}/></div>;}
 if(selected)return renderTextbook(selected.items,selected.id,()=>setGroup(null));
 if(past)return <UnitPastQuestions unit={unit} sections={related} onBack={()=>setPast(false)}/>;
 return <section className="space-y-4"><Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft className="size-4"/> Back to units</Button><h2 className="text-xl font-bold">{grade12Units.find(u=>u.number===unit)?.title??"Unit "+unit}</h2><p className="capitalize text-sm text-muted-foreground">Unit {unit} · {skill}</p>
 <div className="space-y-2"><h3 className="font-semibold">From Textbook</h3>{groups.length?groups.map(g=><button key={g.id} type="button" onClick={()=>setGroup(g.id)} className="block w-full rounded-xl border bg-card p-3 text-left"><span className="block text-xs text-primary">{g.section?"Section "+g.section+" · "+label(g.section):"Original textbook format"}</span><span className="block text-sm font-medium">{g.instruction}</span><span className="text-xs text-muted-foreground">{g.items.length} questions</span></button>):<p className="text-sm text-muted-foreground">No standalone exercises mapped yet.</p>}</div>
 {related.length>0&&<><div className="space-y-2"><h3 className="font-semibold">My Exam Preparation</h3><p className="text-xs text-muted-foreground">Previously prepared in Today. No new generation when opening a set.</p>{!uid?<p>Sign in to see your saved preparation.</p>:error?<p role="alert">Could not read saved preparation.</p>:!ready?<p>Loading saved preparation…</p>:saved.length?saved.map(r=>{const done=r.data.items.filter(q=>r.data.checked?.[q.id]).length;return <button type="button" key={r.id} onClick={()=>setActive(r.id)} className="block w-full rounded-xl border bg-card p-3 text-left"><span className="font-semibold">Section {r.data.section} · {label(r.data.section??"")}</span><span className="block text-xs text-muted-foreground">{done}/{r.data.items.length} checked · {done===r.data.items.length?"Review":done?"Resume":"Start"}{r.id.includes(":archive:")?" · Previous set":""}</span><progress className="h-2 w-full" value={done} max={r.data.items.length}/></button>}):<p className="text-sm text-muted-foreground">No saved Today preparation for this unit and skill yet.</p>}</div><Button variant="outline" onClick={()=>setPast(true)}>Related past paper questions</Button></>}
 </section>;
}
function UnitPastQuestions({unit,sections,onBack}:{unit:number;sections:readonly string[];onBack:()=>void}){
 const {account}=useAuth();const uid=account?.id;const list=useServerFn(listPublishedPastPapers),load=useServerFn(openPublishedPastPaper);
 const papers=useQuery({queryKey:["unit-past-list",uid],enabled:!!uid,queryFn:()=>learningRead(uid!,"past-paper-list",()=>list()),networkMode:"always"});
 const details=useQuery({queryKey:["unit-past-details",uid,papers.data?.map(p=>p.id)],enabled:!!uid&&!!papers.data,queryFn:async()=>{const out=[];for(const p of papers.data??[]){try{out.push({id:p.id,paper:await learningRead(uid!,"past-paper:"+p.id,()=>load({data:p.id}))});}catch(e){if(navigator.onLine)throw e;}}return out;},networkMode:"always",retry:false});
 const title=grade12Units.find(u=>u.number===unit)?.title?.toLowerCase();
 const matches=(topics:string[])=>topics.some(t=>{const clean=t.trim().toLowerCase();return clean===title||new RegExp("^unit\\s*"+unit+"(?:\\s*[:–-].*)?$","i").test(clean)||new RegExp("^grade\\s*12\\s*[:·-]?\\s*unit\\s*"+unit+"(?:\\s*[:–-].*)?$","i").test(clean);});
 const rows=(details.data??[]).map(p=>({...p,keys:p.paper.sections.flatMap(s=>sections.includes(questionCategory(s.key))?s.questions.filter(q=>matches(q.topics)).map(q=>JSON.stringify([s.key,q.number])):[])})).filter(p=>p.keys.length);
 const [active,setActive]=useState<string|null>(null);const chosen=rows.find(p=>p.id===active);
 return <section className="space-y-3"><Button variant="ghost" onClick={chosen?()=>setActive(null):onBack}><ArrowLeft className="size-4"/> Back</Button>{chosen?<PastPaperPractice paper={chosen.paper} id={chosen.id} initialSection={null} questionKeys={chosen.keys} onExit={()=>setActive(null)}/>:<><h3 className="font-semibold">Unit {unit} · Related past papers</h3>{!uid?<p>Sign in to view published questions.</p>:papers.error||details.error?<><p role="alert">Could not load published papers.</p><Button onClick={()=>{void papers.refetch();void details.refetch();}}>Retry</Button></>:papers.isPending||details.isPending?<p>Loading published questions…</p>:rows.length?rows.map(p=><Button key={p.id} variant="outline" className="w-full justify-start" onClick={()=>setActive(p.id)}>{p.paper.year} · {p.paper.region} · {p.keys.length} questions</Button>):<p>No published questions explicitly tagged with this unit. No unrelated questions have been substituted.</p>}</>}</section>;
}
