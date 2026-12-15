import {useState,useEffect,useRef} from "react";
import {Link} from "@tanstack/react-router";
import {Button} from "@/components/ui/button";
import {SYLLABUS} from "@/data/syllabus";
import {G11_SYLLABUS} from "@/data/grade11/syllabus";
import {studentPracticeItems} from "@/lib/student-practice-bank";
import {useLearningRecords} from "@/lib/use-learning";
import {learningSummary} from "@/lib/shared-learning-memory";
import {putLearning} from "@/lib/offline-learning";
import {useAuth} from "@/components/AuthGate";
import {studyDay} from "@/lib/personal-learning-engine";
import type {Profile} from "@/lib/personal-study-profile";
import type {PracticeSkill} from "@/lib/practice";

type Grade=10|11;
type Plan={grade:Grade;unit:number;started:string;skills:PracticeSkill[]};
const skills:PracticeSkill[]=["reading","vocabulary","grammar","listening","speaking","writing"];
export function LowerGradeStudy({uid,grade,profile,view,onLearn,onPractice,onExam}:{uid:string;grade:Grade;profile:Profile;view:"today"|"roadmap"|"weekly"|"monthly"|"analysis";onLearn:()=>void;onPractice:()=>void;onExam:()=>void}){
 const {sync}=useAuth();
 const drafts=useLearningRecords<unknown>(uid,"draft");
 const attempts=useLearningRecords<unknown>(uid,"attempt");
 const completions=useLearningRecords<unknown>(uid,"completion");
 const [error,setError]=useState("");
 const pending=useRef(false);
 const units=(grade===10?SYLLABUS:G11_SYLLABUS).flatMap(n=>n.type==="unit"?[n]:[]);
 const rows=learningSummary(attempts.records,completions.records).filter(r=>r.grade===grade);
 const done=(unit:number,skill:PracticeSkill)=>rows.some(r=>r.unit===unit&&r.skill===skill&&r.completed);
 const complete=(unit:number)=>skills.every(s=>done(unit,s));
 const day=studyDay();
 const key="lower-grade-plan:v1:"+grade;
 const saved=drafts.records.find(r=>r.id===key)?.data as Plan|undefined;
 const valid=!!saved&&saved.grade===grade&&units.some(u=>u.number===saved.unit)&&typeof saved.started==="string"&&Array.isArray(saved.skills)&&saved.skills.length===skills.length&&skills.every(s=>saved.skills.includes(s));
 const plan=valid?saved:undefined;
 const nextUnit=units.find(u=>!complete(u.number));
 const target=plan&&!complete(plan.unit)?units.find(u=>u.number===plan.unit):nextUnit;
 const priority=[...skills].sort((a,b)=>Number(profile.focus.some(x=>x.toLowerCase()===b))-Number(profile.focus.some(x=>x.toLowerCase()===a)));
 const ready=drafts.ready&&attempts.ready&&completions.ready&&!drafts.error&&!attempts.error&&!completions.error;
 useEffect(()=>{
  if(!ready||!sync.prepared||!target||pending.current||plan?.unit===target.number)return;
  pending.current=true;
  void putLearning(uid,"draft",key,{grade,unit:target.number,started:day,skills:priority},true).catch(()=>setError("Could not save study plan. Reopen this page to retry.")).finally(()=>{pending.current=false;});
 },[ready,sync.prepared,target?.number,plan?.unit,uid,grade,key,day]);
 const lessonLink=(unit:number,skill:PracticeSkill)=><Link to="/class" search={{start:true,grade,unit,skill}} className="inline-flex rounded-lg border px-3 py-2 text-sm font-medium text-primary">Study with Saya Owl</Link>;
 if(!ready)return <p role="status">{drafts.error||attempts.error||completions.error?"Could not restore learning records. Your saved data has not been changed.":"Restoring learning progress…"}</p>;
 if(view==="analysis")return <section className="space-y-3"><p className="text-sm text-muted-foreground">Your recorded lesson completions and checked practice answers. These do not certify mastery.</p>{rows.length?rows.map(r=><div key={r.unit+":"+r.skill} className="flex flex-wrap justify-between gap-2 rounded-xl border bg-card p-3 text-sm"><span>Unit {r.unit} · {r.skill}</span><span>{r.completed?"Lesson complete · ":""}{r.matched}/{r.attempted} matched</span></div>):<p>No recorded activity yet.</p>}</section>;
 if(view==="roadmap"||view==="weekly"||view==="monthly")return <section className="space-y-3"><p className="text-sm text-muted-foreground">{units.filter(u=>complete(u.number)).length}/{units.length} units completed. Continue at your own pace.</p>{units.map(u=><details key={u.number} className="rounded-xl border bg-card p-3"><summary className="cursor-pointer font-semibold">Unit {u.number} · {u.title} <span className="text-xs text-muted-foreground">{skills.filter(s=>done(u.number,s)).length}/6</span></summary><div className="mt-3 space-y-2">{u.skills.map(s=><div key={s.kind} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2"><span className="text-sm">{s.label} · {s.detail}{done(u.number,s.kind)?" ✓":""}</span>{lessonLink(u.number,s.kind)}</div>)}</div></details>)}<Button variant="outline" onClick={onExam}>Review with an exam</Button></section>;
 if(!target)return <section className="rounded-xl border bg-card p-4 space-y-2"><h3 className="font-semibold">All recorded unit lessons completed</h3><p>Continue with revision and exams to strengthen your understanding.</p><Button onClick={onPractice}>Practise</Button></section>;
 const order=plan?.unit===target.number?plan.skills:priority;
 const current=order.find(s=>!done(target.number,s))??order[0];
 const available=studentPracticeItems(grade,target.number,current).length;
 const completed=skills.filter(s=>done(target.number,s)).length;
 return <section className="space-y-3">
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 {!sync.prepared&&<p className="text-xs text-muted-foreground">Account sync is incomplete. Existing progress is shown; new plan creation waits for sync.</p>}
 <div className="space-y-3 rounded-xl border bg-card p-4"><p className="text-xs text-muted-foreground">Grade {grade} · Unit {target.number}</p><h3 className="text-xl font-semibold">{target.title}</h3><div className="flex justify-between text-xs text-muted-foreground"><span>{completed}/6 lessons completed</span><span>{Math.round(completed/6*100)}%</span></div><progress className="h-2 w-full" value={completed} max={6}/>{plan&&plan.started<day&&<p className="text-sm text-muted-foreground">Continue your unfinished unit today. Regular daily study helps you progress.</p>}<div className="rounded-lg bg-primary/5 p-3"><p className="text-xs text-primary">Continue learning</p><h4 className="font-semibold capitalize">{current}</h4><p className="text-sm">{target.skills.find(s=>s.kind===current)?.detail}</p><div className="mt-2">{lessonLink(target.number,current)}</div></div><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={onLearn}>Open textbook</Button>{available>0&&<Button variant="outline" onClick={onPractice}>Practise questions</Button>}</div></div>
 <div className="rounded-xl border bg-card p-3 space-y-2"><h4 className="font-semibold">Unit study plan</h4>{order.map(s=><div key={s} className="flex items-center justify-between gap-2 rounded-lg border p-3"><span className="capitalize text-sm">{s}</span><span className="text-xs text-muted-foreground">{done(target.number,s)?"Completed":s===current?"Current":"Pending"}</span></div>)}</div>
 <p className="text-xs text-muted-foreground">Progress advances using existing lesson completion records. Textbook activities and answers are unchanged.</p>
 </section>;
}
