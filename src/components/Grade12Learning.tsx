import {writingSetComplete} from "@/lib/writing-choice";
import { curriculumPath,materializeChoice,type CurriculumChoice } from "@/lib/adaptive-curriculum";
import { practiceCategories } from "@/lib/past-papers/student-ui";
import { RelatedExamLearning } from "@/components/grade12/RelatedExamLearning";
import { useAuth } from "@/components/AuthGate";
import { prepareTodayExam, todayExamKey, type TodayExamSaved } from "@/lib/today-exam-preparation";
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, ChevronDown, ChevronRight, Clock3, Circle, GraduationCap } from "lucide-react";

import { examCoverage } from "@/lib/exam-study-planner";
import { mergeLearningEvidence, learningSummary } from "@/lib/shared-learning-memory";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useLearningRecords } from "@/lib/use-learning";
import { getLearning, putLearning, saveCheckpointSubmission } from "@/lib/offline-learning";
import { buildStudyPlan, studyBank, studyDay, studyEvidence, studyMatch, studyUnit, assessmentPool, balancedCheckpoint, unitCheckpointPool, curriculumGroups, objectiveStatus, type StudyTask, type StudyEvidence } from "@/lib/personal-learning-engine";
import type { Profile } from "@/lib/personal-study-profile";
import type { TopicItem } from "@/lib/past-papers/topic-bank";
import { textbookUnitNumbers } from "@/data/grade12/textbookUnits";
import { grade12Units, grade12Skills, grade12SkillTopics } from "@/data/grade12/syllabus";

const bank=studyBank();
type Plan={type:"daily-study-plan";tasks:StudyTask[]};
function validPlan(value:unknown):value is Plan{
 const p=value as Plan|undefined;
 return p?.type==="daily-study-plan"&&Array.isArray(p.tasks)&&p.tasks.every(t=>t.unit>=1&&t.unit<=12&&["grammar","reading","vocabulary"].includes(t.skill)&&Array.isArray(t.questions)&&t.questions.length>=4&&t.questions.every(q=>bank.some(b=>b.id===q.id)));
}
export function Grade12Learning({uid,profile,view,studyTask}:{uid:string;profile:Profile;studyTask?:string;view:"today"|"weekly"|"monthly"|"analysis"|"roadmap"}){
 const {session}=useAuth();
 const navigate=useNavigate();
 const token=session?.access_token??"";
 const records=useLearningRecords<unknown>(uid,"draft");
 const attempts=useLearningRecords<unknown>(uid,"attempt");
 const completions=useLearningRecords<unknown>(uid,"completion");
 const evidence=useMemo(()=>mergeLearningEvidence(bank,studyEvidence(records.records),attempts.records),[records.records,attempts.records]);
 const summary=useMemo(()=>learningSummary(attempts.records,completions.records),[attempts.records,completions.records]);
 const [day,setDay]=useState(studyDay),[active,setActive]=useState<StudyTask|null>(null),[error,setError]=useState("");
 useEffect(()=>{const timer=window.setInterval(()=>setDay(studyDay()),60000);return()=>window.clearInterval(timer);},[]);
 const key="daily-study-plan:v3:"+day;
 const stored=records.records.find(r=>r.id===key)?.data;
 const tasks=useMemo(()=>validPlan(stored)?stored.tasks:buildStudyPlan(profile,bank,evidence,day),[stored,profile,evidence,day]);
 useEffect(()=>{if(!records.ready||!attempts.ready||!completions.ready||records.error||attempts.error||completions.error||validPlan(stored)||!tasks.length||view!=="today")return;
  let live=true;void putLearning(uid,"draft",key,{type:"daily-study-plan",tasks} satisfies Plan,true).then(async()=>{if(!validPlan(await getLearning(uid,"draft",key)))throw Error("Plan not saved");}).catch(()=>{if(live)setError("Could not save today's plan. Try reopening My Study.");});return()=>{live=false;};
 },[uid,key,records.ready,records.error,attempts.ready,attempts.error,completions.ready,completions.error,stored,tasks,view]);
 const done=(t:StudyTask)=>t.questions.slice(1).every(q=>evidence.some(e=>e.session===t.id&&e.question===q.id));

 const groups=useMemo(()=>curriculumGroups(bank),[]);
 const [expanded,setExpanded]=useState<number|null>(null);
 const [restoredTask,setRestoredTask]=useState(false);
 useEffect(()=>{if(restoredTask||!records.ready||!studyTask||view!=="today")return;const saved=tasks.find(t=>t.id===studyTask)??records.records.flatMap(r=>validPlan(r.data)?r.data.tasks:[]).find(t=>t.id===studyTask);if(saved){setActive(saved);setRestoredTask(true);}},[restoredTask,records.ready,records.records,studyTask,view,tasks]);
 const [assessmentUnit,setAssessmentUnit]=useState<number|null>(null);
 const [period,setPeriod]=useState<"weekly"|"monthly"|null>(null);
 const coverage=useMemo(()=>examCoverage(attempts.records,evidence,day),[attempts.records,evidence,day]);
 type ExtraSkill=typeof grade12Skills[number];
 type DailyChoice=CurriculumChoice;
 const [extraSkill,setExtraSkill]=useState<ExtraSkill|null>(null);
 const [exam,setExam]=useState<string|null>(null);
 const [examTarget,setExamTarget]=useState<{unit:number;id:string;skill:string}|null>(null);
 const path=useMemo(()=>curriculumPath(bank,evidence,completions.records,day,profile),[evidence,completions.records,day,profile]);
 type UnitPlan={unit:number;createdDay:string;choices:DailyChoice[];planner:string;reason:string};
 const [localPlan,setLocalPlan]=useState<UnitPlan|null>(null);
 const [initializing,setInitializing]=useState(false);
 const [initialFailed,setInitialFailed]=useState(false);
 const [override,setOverride]=useState<DailyChoice|null>(null);
 const [checkpoint,setCheckpoint]=useState(false);
 const planLock=useRef(false);
 const allPlans=records.records.filter(r=>r.id.startsWith("continuous-unit:v1:")).map(r=>r.data as UnitPlan).filter(p=>p&&Number.isInteger(p.unit)&&p.unit>=1&&p.unit<=12&&Array.isArray(p.choices)&&p.choices.length>0);
 const plans=[...allPlans.filter(p=>p.unit!==localPlan?.unit),...(localPlan?[localPlan]:[])].sort((a,b)=>a.unit-b.unit);
 const objectiveDone=(c:DailyChoice)=>{
  const o=path.find(o=>o.objectiveId===c.objectiveId);
  const curriculumComplete=!!(o&&(o.state==="proficient"||o.state==="reviewed"))||!!(c.task&&done(c.task));
  const examsComplete=c.sections.every(section=>{const saved=records.records.find(r=>r.id===todayExamKey(c.id,section))?.data as TodayExamSaved|undefined;return !!saved?.items?.length&&writingSetComplete(saved.items,saved.checked??{},section);});
  return curriculumComplete&&examsComplete;
 };
 const initialUnit=path.find(o=>o.state!=="proficient"&&o.state!=="reviewed")?.unit??12;
 const unfinishedPlan=plans.find(p=>p.choices.some(c=>!objectiveDone(c)));
 const checkpointPending=plans.find(p=>p.choices.every(objectiveDone)&&!records.records.some(r=>r.id.startsWith("study-checkpoint:v2:unit:"+p.unit+":")&&typeof (r.data as {matched?:number})?.matched==="number")&&!records.records.some(r=>r.id==="continuous-unit-reviewed:v1:"+p.unit));
 const targetUnit=unfinishedPlan?.unit??checkpointPending?.unit??(plans.length?Math.max(initialUnit,plans[plans.length-1].unit+1):initialUnit);
 const plan=plans.find(p=>p.unit===targetUnit);
 const nextChoice=plan?.choices.find(c=>!objectiveDone(c));
 const choice=override??nextChoice;
 useEffect(()=>{
  if(view!=="today"||!records.ready||!attempts.ready||!completions.ready||records.error||attempts.error||completions.error||plan||targetUnit>12||initialFailed||planLock.current)return;
  const objectives=path.filter(o=>o.unit===targetUnit);
  if(!objectives.length)return;
  planLock.current=true;setInitializing(true);
  void(async()=>{
   try{
    let order=objectives.map((_,i)=>i),planner="Curriculum fallback",reason="Follow the unit curriculum in a connected sequence.";
    if(token&&navigator.onLine)try{
     const response=await fetch("/api/mock-exam",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},signal:AbortSignal.timeout(80000),body:JSON.stringify({studyPlanner:true,unitPlan:true,coverage:profile.coverage,candidates:objectives.map(({objectiveId,task,...o},index)=>({...o,index}))})});
     const result=await response.json() as {order?:number[];reason?:string;planner?:string};
     if(response.ok&&Array.isArray(result.order)&&result.order.length===objectives.length&&new Set(result.order).size===objectives.length&&result.order.every(i=>Number.isInteger(i)&&i>=0&&i<objectives.length)){order=result.order;planner=result.planner??planner;reason=result.reason??reason;}
    }catch{/* Saved curriculum remains usable offline. */}
    const legacy=records.records.filter(r=>r.id.startsWith("today-connected-plan:v1:")).map(r=>r.data as DailyChoice).filter(c=>c?.unit===targetUnit).reverse();
    const choices=order.map((index,sequence)=>{
     const o=objectives[index],prior=legacy.find(c=>c.objectiveId===o.objectiveId||(!c.objectiveId&&c.skill===o.skill));
     if(prior)return {...prior,objectiveId:o.objectiveId,sequence};
     return materializeChoice(o,day,sequence,o.sections,reason,planner);
    });
    const next:UnitPlan={unit:targetUnit,createdDay:day,choices,planner,reason};
    await putLearning(uid,"draft","continuous-unit:v1:"+targetUnit,next,true);
    if(!await getLearning(uid,"draft","continuous-unit:v1:"+targetUnit))throw Error("Plan not saved");
    setLocalPlan(next);
   }catch{setInitialFailed(true);setError("Could not prepare the unit plan. Please retry.");}
   finally{planLock.current=false;setInitializing(false);}
  })();
 },[view,records.ready,attempts.ready,completions.ready,records.error,attempts.error,completions.error,targetUnit,plan,initialFailed,token,uid,path,day]);
 useEffect(()=>{
  if(restoredTask||!studyTask||!records.ready||view!=="today")return;
  const saved=[...plans.flatMap(p=>p.choices),...records.records.filter(r=>r.id.startsWith("today-connected-plan:v1:")).map(r=>r.data as DailyChoice)].find(c=>c?.id===studyTask);
  if(!saved)return;
  setOverride(saved);if(saved.task)setActive(saved.task);else setExtraSkill(saved.skill as ExtraSkill);setRestoredTask(true);
 },[studyTask,records.ready,records.records,restoredTask,view,plan]);
 const lastStudy=[...evidence.map(e=>e.day),...attempts.records.filter(r=>(r.data as {grade?:number})?.grade===12).map(r=>studyDay(new Date(r.updatedAt))),...completions.records.filter(r=>(r.data as {grade?:number})?.grade===12).map(r=>studyDay(new Date(r.updatedAt)))].sort().at(-1)??plan?.createdDay??day;
 const inactiveDays=Math.max(0,Math.floor((Date.parse(day)-Date.parse(lastStudy))/86400000));
 const exitObjective = () => {
  setActive(null);
  setExtraSkill(null);
  setExam(null);
  setExamTarget(null);
  setOverride(null);
  setQuickCheck(false);
  if (studyTask) {
   void navigate({ to: "/grade-12", search: { area: "study" }, replace: true, resetScroll: false });
  }
 };
 const coach=useCallback((context:string|null,blocked:boolean)=>{window.dispatchEvent(new CustomEvent("saya-today-coach",{detail:{context,blocked}}));},[]);
 const [quickCheck,setQuickCheck]=useState(false);
 const [preparation,setPreparation]=useState<Record<string,string>>({});
 const prepId=choice?.id??"",prepUnit=choice?.unit??0,prepSections=choice?.sections.join(",")??"";
 useEffect(()=>{
  if(view!=="today"||!records.ready||!attempts.ready||!completions.ready||!token||!prepId||!prepSections)return;
  let live=true;
  for(const section of prepSections.split(",")){
   const key=todayExamKey(prepId,section);
   setPreparation(old=>({...old,[key]:"Preparing questions…"}));
   void prepareTodayExam(uid,token,prepUnit,prepId,section).then(()=>{if(live)setPreparation(old=>({...old,[key]:"Ready"}));},()=>{if(live)setPreparation(old=>({...old,[key]:"Open to retry"}));});
  }
  return()=>{live=false;};
 },[view,records.ready,attempts.ready,completions.ready,token,prepId,prepUnit,prepSections,uid]);
 const examProgress=(section:string,taskId=prepId)=>{
  const k=todayExamKey(taskId,section);
  const saved=records.records.find(r=>r.id===k)?.data as TodayExamSaved|undefined;
  if(saved?.items?.length){const count=saved.items.filter(q=>saved.checked?.[q.id]).length;return writingSetComplete(saved.items,saved.checked??{},section)?"Completed · Learn More":count?count+"/"+saved.items.length+" checked":saved.items.length+" questions ready";}
  return preparation[k]??"Open practice";
 };
 const chosenTask=choice?.task??tasks.find(t=>t.id===choice?.id);
 const unitObjectives=plan?.choices??[];
 const unitProgress=unitObjectives.filter(objectiveDone).length;
 const lessonDone=!!choice&&(chosenTask?done(chosenTask):completions.records.some(r=>{const d=r.data as {grade?:number;unit?:number;skill?:string};return d?.grade===12&&d.unit===choice.unit&&d.skill===choice.skill;}));

 if(!records.ready||!attempts.ready||!completions.ready)return <p role="status">Loading your learning history…</p>;
 if(records.error||attempts.error||completions.error)return <p role="alert">Learning history unavailable. Your saved progress has not been replaced.</p>;
 if(view==="roadmap"&&assessmentUnit!==null)return <section className="space-y-3"><Button variant="outline" onClick={()=>setAssessmentUnit(null)}><ArrowLeft className="size-4"/> Back to Roadmap</Button><StudyAssessment key={"unit:"+assessmentUnit} uid={uid} period="unit" unit={assessmentUnit} day={day} evidence={evidence}/></section>;
 if(view==="roadmap")return <section className="space-y-3"><h3 className="text-lg font-semibold">Curriculum roadmap</h3><p className="text-sm text-muted-foreground">Follow the textbook sequence. Proficiency requires independent answer evidence; unsupported objectives are not marked complete.</p>{grade12Units.map(u=><article key={u.number} className="rounded-xl border bg-card p-3"><button type="button" aria-expanded={expanded===u.number} className="w-full text-left font-semibold" onClick={()=>setExpanded(expanded===u.number?null:u.number)}>Unit {u.number} · {u.title}</button>{expanded===u.number&&<div className="mt-3 space-y-3"><Button variant="outline" onClick={()=>setAssessmentUnit(u.number)}>Unit knowledge checkpoint</Button>{grade12Skills.map(skill=>{const objectives=groups.filter(g=>g.unit===u.number&&g.skill===skill);return <div key={skill} className="border-t pt-2"><Link to="/grade-12" search={{area:"lessons",skill,unit:textbookUnitNumbers.find(n=>n===u.number),studyFrom:"roadmap"}} className="font-medium text-primary">{grade12SkillTopics[u.number][skill]}</Link><p className="text-xs capitalize text-muted-foreground">{skill}</p>{objectives.length?objectives.map(g=>{const result=objectiveStatus(g.items,evidence,day);return <p key={g.key} className="text-sm">{g.title} · {result.status} · {result.matched}/{result.assessed} matched</p>}):<p className="text-sm text-muted-foreground">Use existing lesson · automated assessment not available</p>}</div>})}</div>}</article>)}</section>;
 if(view==="analysis")return <section className="space-y-3"><h3 className="font-semibold">Learning evidence</h3><ExamCoverage coverage={coverage}/><div className="rounded-xl border bg-card p-4 space-y-2"><h4 className="font-semibold">Learning across the academy</h4><p className="text-sm">Lesson completions and saved practice answers from Learn, Practice and past papers. Completion does not certify mastery.</p>{summary.filter(x=>x.grade===12).map(x=><div key={x.unit+":"+x.skill} className="flex flex-wrap justify-between gap-2 text-sm"><span>{x.unit?"Unit "+x.unit+" · ":""}{x.skill}</span><span>{x.completed?"Lesson complete · ":""}{x.matched}/{x.attempted} saved matches</span></div>)}</div>{(["grammar","vocabulary","reading"] as const).map(skill=>{const rows=evidence.filter(e=>e.skill===skill&&!e.assisted);const unique=new Map(rows.map(e=>[e.question,e]));const matched=[...unique.values()].filter(e=>e.matched).length;return <article key={skill} className="rounded-xl border bg-card p-4"><h4 className="font-semibold capitalize">{skill}</h4><p className="text-sm">{unique.size?matched+" / "+unique.size+" independent answers matched":"Not assessed yet"}</p><p className="text-xs text-muted-foreground">Suggested-answer matching is evidence, not an official exam score or mastery certification.</p></article>;})}</section>;
 if(view==="weekly"||view==="monthly")return <StudyAssessment key={view+day} uid={uid} period={view} day={day} evidence={evidence} />;
 if(exam&&examTarget)return <RelatedExamLearning uid={uid} unit={examTarget.unit} taskId={examTarget.id} skill={examTarget.skill} initialSection={exam} onExit={exitObjective} onCoach={coach}/>;
 if(extraSkill&&choice)return <section data-saya-home-section className="rounded-xl border bg-card p-4 space-y-3"><Button variant="outline" onClick={exitObjective}><ArrowLeft className="size-4"/> Back to My Study</Button><h3 className="text-xl font-semibold">{grade12SkillTopics[choice.unit][extraSkill]}</h3><p className="text-sm capitalize">Grade 12 · Unit {choice.unit} · {extraSkill}</p><Link to="/class" search={{start:true,grade:12,unit:choice.unit,skill:extraSkill,studyTask:choice.id,studyFrom:"today"}} className="block rounded-lg border p-3 text-primary">Study with Saya Owl</Link><Link to="/grade-12" search={{area:"lessons",skill:extraSkill,unit:textbookUnitNumbers.find(n=>n===choice.unit),studyTask:choice.id,studyFrom:"today"}} className="block rounded-lg border p-3 text-primary">Open textbook</Link><p className="text-sm">Complete the actual textbook activity. Mark the lesson complete on the textbook page when finished.</p><Button onClick={exitObjective}>Return to today's plan</Button></section>;
 if(active)return <Session key={active.id} task={active} uid={uid} day={day} evidence={evidence} assessment={quickCheck} onExit={exitObjective}/>;
 if(view==="today"&&checkpointPending&&!unfinishedPlan){if(checkpoint)return <section className="space-y-3"><Button variant="outline" onClick={()=>setCheckpoint(false)}>Back to unit plan</Button><StudyAssessment uid={uid} period="unit" unit={checkpointPending.unit} day={day} evidence={evidence}/></section>;return <section className="space-y-3"><h3 className="font-semibold">Unit {checkpointPending.unit} learning completed</h3><p>Review your understanding before continuing. Completed activities are not a guarantee of mastery.</p><Button onClick={()=>setCheckpoint(true)}>Unit knowledge check</Button><Button variant="outline" onClick={()=>void putLearning(uid,"draft","continuous-unit-reviewed:v1:"+checkpointPending.unit,{day,reviewLater:true},true)}>Continue and review later</Button></section>;}
 if(view==="today"&&period)return <section className="space-y-3"><Button variant="outline" onClick={()=>setPeriod(null)}>Back to Today</Button><StudyAssessment key={period+day} uid={uid} period={period} day={day} evidence={evidence}/></section>;
 if(view==="today"&&targetUnit>12&&!choice)return <section className="space-y-3"><p>All unit plans completed. Continue spaced revision.</p><Link to="/grade-12" search={{area:"practice"}} className="block text-primary underline">Open Practice · Revision</Link><Button onClick={()=>setPeriod("weekly")}>Weekly assessment</Button><Button onClick={()=>setPeriod("monthly")}>Monthly assessment</Button></section>;
 if(!choice)return <section className="space-y-3">{initialFailed?<><p role="alert">{error}</p><Button onClick={()=>{setError("");setInitialFailed(false);}}>Retry plan</Button></>:<p role="status">{initializing?"Preparing your personalized curriculum plan…":"Loading curriculum objectives…"}</p>}</section>;
 const recommended = new Set([...choice.sections, ...(choice.skill === "reading" ? ["IV-B", "V", "VI"] : [])]);
 const relatedSections = practiceCategories.filter(({ id }) => recommended.has(id));
 const otherSections = practiceCategories.filter(({ id }) => !recommended.has(id));
 const dueObjectives = path.filter((objective) => objective.due);
 const progress = Math.round((unitProgress / Math.max(1, unitObjectives.length)) * 100);
 const title = chosenTask?.title ?? grade12SkillTopics[choice.unit][choice.skill];

 const examTile = ({ id, label }: (typeof practiceCategories)[number]) => {
   const target = choice.sections.includes(id)
     ? choice
     : plan?.choices.find((objective) => objective.sections.includes(id))
       ?? { id: "unit-exam:v1:" + choice.unit, unit: choice.unit, skill: choice.skill };

   return (
     <button key={id} type="button" onClick={() => {
       setExamTarget({ unit: target.unit, id: target.id, skill: target.skill });
       setExam(id);
     }} className="flex min-h-14 w-full items-center gap-3 rounded-xl border bg-card px-3 py-2 text-left transition-colors hover:border-primary hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary">
       <span className="grid min-h-8 w-10 shrink-0 place-items-center rounded-lg bg-muted text-xs font-semibold">{id}</span>
       <span className="min-w-0 flex-1">
         <span className="block text-sm font-semibold">{label}</span>
         <span className="block text-xs text-muted-foreground">{examProgress(id, target.id)}</span>
       </span>
       <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
     </button>
   );
 };

 return (
   <section className="min-w-0 space-y-4">
     <header className="rounded-2xl bg-primary p-4 text-primary-foreground sm:p-6">
       <div className="flex items-center gap-2 text-sm font-medium">
         <GraduationCap aria-hidden="true" className="size-5 shrink-0" />
         <span>Unit {choice.unit} · {grade12Units.find((unit) => unit.number === choice.unit)?.title}</span>
       </div>
       <div className="mt-2 grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
         <div className="min-w-0">
           <h2 className="break-words text-xl font-bold leading-tight tracking-tight sm:text-2xl">{title}</h2>
           <p className="mt-1 text-sm capitalize">{choice.skill} · {lessonDone ? "Reviewed" : "Current lesson"}</p>
           <div className="mt-4 max-w-md">
             <div className="mb-1.5 flex justify-between gap-2 text-xs font-medium">
               <span>{unitProgress} of {unitObjectives.length} objectives completed</span>
               <span className="tabular-nums">{progress}%</span>
             </div>
             <div role="progressbar" aria-label="Unit learning progress" aria-valuemin={0} aria-valuemax={Math.max(1, unitObjectives.length)} aria-valuenow={unitProgress} className="h-1.5 overflow-hidden rounded-full bg-primary-foreground/25">
               <div className="h-full rounded-full bg-primary-foreground motion-safe:transition-[width]" style={{ width: progress + "%" }} />
             </div>
           </div>
         </div>
         <div className="grid gap-1">
           <Button variant="secondary" className="h-auto min-h-11 justify-between gap-4 px-4 py-2.5" onClick={() => {
             setQuickCheck(false);
             if (chosenTask) setActive(chosenTask);
             else setExtraSkill(choice.skill as ExtraSkill);
           }}>
             {lessonDone ? "Review lesson" : "Continue learning"}<ArrowRight aria-hidden="true" className="size-4" />
           </Button>
           {chosenTask && (
             <button type="button" className="min-h-9 rounded-md px-2 text-xs font-medium underline underline-offset-4 hover:bg-primary-foreground/10 focus-visible:outline-2 focus-visible:outline-primary-foreground" onClick={() => {
               setQuickCheck(true);
               setActive({ ...chosenTask, id: day + ":knowledge-check:" + crypto.randomUUID() });
             }}>Check your understanding</button>
           )}
         </div>
       </div>
     </header>

     <details className="rounded-xl border bg-card p-3"><summary className="cursor-pointer font-medium">Review learning progress</summary><div className="mt-3 flex flex-wrap gap-2"><Button variant="outline" onClick={()=>setPeriod("weekly")}>Weekly assessment</Button><Button variant="outline" onClick={()=>setPeriod("monthly")}>Monthly assessment</Button><Link to="/progress" search={{grade:12}} className="inline-flex items-center px-3 text-sm text-primary underline">My Progress</Link></div></details>
     {inactiveDays >= 1 && (
       <div role="status" className="flex items-start gap-2 rounded-xl border bg-card p-3 text-sm">
         <Clock3 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
         <p>{inactiveDays >= 3 ? "It has been " + inactiveDays + " days since your last recorded study. Try to study regularly." : "Continue your unfinished lesson today. A little regular practice helps."}</p>
       </div>
     )}
     {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

     <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(16rem,2fr)]">
       <section className="min-w-0 space-y-2">
         <h3 className="font-semibold">Exam preparation</h3>
         {relatedSections.length > 0 && <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">{relatedSections.map(examTile)}</div>}
         {otherSections.length > 0 && (
           <details className="group rounded-xl border bg-card">
             <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
               <span>{relatedSections.length ? "Other exam sections" : "Exam sections"} ({otherSections.length})</span>
               <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-open:rotate-180" />
             </summary>
             <div className="grid gap-2 border-t p-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">{otherSections.map(examTile)}</div>
           </details>
         )}
         {choice.skill === "listening" && <p className="text-xs text-muted-foreground">Listening practice is available in the textbook lesson. Other exam sections are optional.</p>}
       </section>
       <section className="min-w-0 space-y-2">
         <h3 className="font-semibold">Study plan</h3>
         <details className="group rounded-xl border bg-card">
           <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
             <span>View unit study plan</span>
             <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-open:rotate-180" />
           </summary>
           <div className="space-y-0.5 border-t p-2">
             {unitObjectives.map((objective) => {
               const completed = objectiveDone(objective);
               const current = objective.id === choice.id;
               const Icon = completed ? CheckCircle2 : current ? BookOpen : Circle;
               return (
                 <button key={objective.id} type="button" aria-current={current ? "step" : undefined} onClick={() => setOverride(objective)}
                   className={"flex min-h-10 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left " + (current ? "bg-primary/10 text-primary" : "hover:bg-muted/60")}>
                   <Icon aria-hidden="true" className={"size-4 shrink-0 " + (completed || current ? "text-primary" : "text-muted-foreground/60")} />
                   <span className="min-w-0 flex-1">
                     <span className="block text-sm font-medium capitalize">{objective.skill}</span>
                     <span className="block break-words text-xs text-muted-foreground">{objective.task?.title ?? grade12SkillTopics[objective.unit][objective.skill]}</span>
                   </span>
                   {(current || completed) && <span className="text-xs text-muted-foreground">{completed ? "Done" : "Current"}</span>}
                 </button>
               );
             })}
             <p className="px-2 pt-2 text-xs text-muted-foreground">{plan?.reason}</p>
           </div>
         </details>
         <details className="group rounded-xl border bg-card">
           <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
             <span>Smart revision {dueObjectives.length > 0 && "(" + dueObjectives.length + " due)"}</span>
             <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-open:rotate-180" />
           </summary>
           <div className="space-y-2 border-t p-2">
             {dueObjectives.slice(0, 3).map((objective) => (
               <div key={objective.objectiveId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 p-2 text-sm">
                 <span className="min-w-0 break-words font-medium">Unit {objective.unit} · {objective.title}</span>
                 {objective.task && <Button variant="outline" size="sm" onClick={() => {
                   if (objective.task) setActive({ ...objective.task, id: day + ":review:" + crypto.randomUUID() });
                 }}>Review</Button>}
               </div>
             ))}
             <p className="px-1 text-xs text-muted-foreground">Use Revision for previous mistakes and spaced review.</p>
           </div>
         </details>
       </section>
     </div>
   </section>
 );
}
async function record(uid:string,e:StudyEvidence){
 const id="study-evidence:v1:"+crypto.randomUUID();
 await putLearning(uid,"draft",id,e,true);
 if(!await getLearning(uid,"draft",id))throw Error("Answer not saved");
}
function Session({task,uid,evidence,onExit,assessment=false}:{task:StudyTask;uid:string;day:string;evidence:StudyEvidence[];onExit:()=>void;assessment?:boolean}){
 const [step,setStep]=useState<"teach"|"example"|"practice">(()=>assessment||task.questions.slice(1).some(q=>evidence.some(e=>e.session===task.id&&e.question===q.id))?"practice":"teach"),[idx,setIdx]=useState(()=>{const next=task.questions.slice(1).findIndex(q=>!evidence.some(e=>e.session===task.id&&e.question===q.id));return Math.max(0,next);}),[answer,setAnswer]=useState(""),[hint,setHint]=useState(false),[feedback,setFeedback]=useState<boolean|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const questions=task.questions.slice(1);
 const q=questions[idx];
 const example=task.questions[0];
 const existing=evidence.find(e=>e.session===task.id&&e.question===q?.id);
 const [reteach,setReteach]=useState(false);

 async function check(){if(!q||!answer.trim()||busy)return;setBusy(true);setError("");const matched=studyMatch(q,answer);try{await record(uid,{type:"study-evidence",grade:12,day:studyDay(),session:task.id,question:q.id,skill:task.skill,unit:task.unit,matched,assisted:hint||(!assessment&&idx===0),answer});setFeedback(matched);if(!matched&&!assessment)setReteach(true);}catch{setError("Answer could not be saved. Retry.");}finally{setBusy(false);}}
 return <section data-saya-home-section className="space-y-3 rounded-xl border bg-card p-4"><Button variant="outline" disabled={busy} onClick={onExit}><ArrowLeft className="size-4"/> Back to My Study</Button><h3 className="text-xl font-semibold">{task.title}</h3><p className="text-sm text-muted-foreground">Grade 12 · Unit {task.unit} · {step==="teach"?"Learn":step==="example"?"Worked example":"Practice"}</p>
 {step==="teach"?<div className="space-y-3"><p>Study the existing textbook lesson before answering questions.</p><Link to="/class" search={{start:true,grade:12,unit:task.unit,skill:task.skill,studyTask:task.id,studyFrom:"today"}} className="block rounded-lg border p-3 font-semibold text-primary">Open Saya Owl classroom</Link><Link to="/grade-12" search={{area:"lessons",skill:task.skill,unit:textbookUnitNumbers.find(n=>n===task.unit),studyTask:task.id,studyFrom:"today"}} className="block rounded-lg border p-3 text-primary">Open textbook · {grade12SkillTopics[task.unit][task.skill]}</Link><p className="text-xs text-muted-foreground">Use Back to Learning Session after studying. Opening a lesson is not recorded as mastery.</p><Button onClick={()=>setStep("example")}>Review worked example</Button></div>:step==="example"?<div className="space-y-3"><Question q={example}/><div className="rounded-lg bg-muted p-3"><p className="font-semibold">Suggested answer</p><p>{example.answer}</p><p className="text-sm">{example.hint||"Compare the question with the answer. Identify the required change or information before practising independently."}</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={()=>setStep("teach")}><ArrowLeft className="size-4"/> Back to lesson</Button><Button onClick={()=>setStep("practice")}>Start guided practice</Button></div></div>:<><p className="text-sm font-medium">{idx===0&&!assessment?"Guided practice":"Independent practice"} · {idx+1}/{questions.length}</p><Question q={q}/>{existing?<div className={"rounded-lg border p-3 "+(existing.matched?"border-green-500 bg-green-500/10":"border-amber-500 bg-amber-500/10")}><p>Previously checked: {existing.answer}</p><p>{existing.matched?"Matched":"Compare your answer"}</p><p>{q.answer}</p></div>:<><textarea aria-label="Your answer" className="w-full rounded-lg border bg-background p-3" rows={3} value={answer} disabled={feedback!==null||busy} onChange={e=>setAnswer(e.target.value)}/>{idx===0&&!assessment&&<Button variant="outline" onClick={()=>setHint(true)}>Show guidance</Button>}{hint&&<p className="text-sm">{q.hint||q.instruction}</p>}{feedback===null?<Button disabled={!answer.trim()||busy} onClick={()=>void check()}>Check answer</Button>:<div className={"rounded-lg border p-3 "+(feedback?"border-green-500 bg-green-500/10":"border-amber-500 bg-amber-500/10")}><p>{feedback?"Matched":"Compare your answer"}</p><p>{q.answer}</p><p className="text-sm">{q.hint||"Review the worked example. A different valid answer may require teacher review."}</p></div>}</>}{reteach&&<div className="rounded-lg border p-3 space-y-2"><p className="font-semibold">Review the concept before continuing</p><p className="text-sm">{task.skill==="grammar"?"Identify the required transformation, the subject and verb, then compare the sentence structure.":task.skill==="vocabulary"?"Read the context, identify the required part of speech and check the word form.":"Find the evidence in the passage and construct a complete answer using the question."}</p><Button variant="outline" onClick={()=>{setReteach(false);setStep("example")}}>Review worked example</Button><Button variant="outline" onClick={()=>setReteach(false)}>I have reviewed the feedback</Button></div>}{error&&<p role="alert">{error}</p>}<div className="flex justify-between"><Button variant="outline" disabled={busy||(assessment&&idx===0)} onClick={()=>{if(!idx){if(!assessment)setStep("example");return;}setIdx(i=>i-1);setAnswer("");setHint(false);setFeedback(null);}}>Previous</Button><Button disabled={(!existing&&feedback===null)||busy||reteach} onClick={()=>{if(idx===questions.length-1)onExit();else{setIdx(i=>i+1);setAnswer("");setHint(false);setFeedback(null);}}}>{idx===questions.length-1?"Return to today’s plan":"Next question"}</Button></div></>}
 </section>;
}
function Question({q}:{q:TopicItem}){return <div className="space-y-2"><p className="text-xs text-muted-foreground">{q.source}</p><p className="text-sm">{q.instruction}</p>{q.context&&<details><summary>Reference passage / example</summary><p className="whitespace-pre-wrap">{q.context}</p></details>}<p className="font-medium whitespace-pre-wrap">{q.text}</p></div>;}
function StudyAssessment({uid,period,day,evidence,unit}:{uid:string;period:"weekly"|"monthly"|"unit";day:string;evidence:StudyEvidence[];unit?:number}){
 const days=period==="weekly"?7:30;
 const first=[...evidence].filter(e=>!e.assisted).sort((a,b)=>a.day.localeCompare(b.day))[0]?.day;
 const elapsed=first?Math.floor((Date.parse(day)-Date.parse(first))/86400000):0;
 const start=first??day;
 const pool=period==="unit"?unitCheckpointPool(bank,evidence,unit??0,day):assessmentPool(bank,evidence,start,day);
 const records=useLearningRecords<unknown>(uid,"draft");
 const prefix="study-checkpoint:v2:"+period+":"+(unit??0)+":";
 type Checkpoint={type:"checkpoint";items:string[];answers:Record<string,string>;matched?:number;day:string};
 const history=records.records.filter(r=>r.id.startsWith(prefix)).map(r=>({id:r.id,data:r.data as Checkpoint})).filter(r=>r.data?.type==="checkpoint"&&Array.isArray(r.data.items)&&r.data.items.every(id=>bank.some(q=>q.id===id))).sort((a,b)=>b.data.day.localeCompare(a.data.day)||b.id.localeCompare(a.id));
 const pending=history.find(r=>typeof r.data.matched!=="number");
 const [opened,setOpened]=useState<string|null>(null),[answers,setAnswers]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const current=history.find(r=>r.id===opened);
 const items=current?.data.items.map(id=>bank.find(q=>q.id===id)!).filter(Boolean)??[];
 const label=period==="unit"?"Unit "+unit:period;
 const latest=history.find(r=>typeof r.data.matched==="number");
 const since=latest?Math.floor((Date.parse(day)-Date.parse(latest.data.day))/86400000):elapsed;
 const ready=period==="unit"||since>=days-1;
 async function startCheckpoint(){
  setBusy(true);setError("");
  try{
   if(pending){setOpened(pending.id);setAnswers(pending.data.answers??{});return;}
   const id=prefix+crypto.randomUUID();
   const selected=balancedCheckpoint(pool,period==="weekly"?10:period==="unit"?15:20);
   await putLearning(uid,"draft",id,{type:"checkpoint",items:selected.map(q=>q.id),answers:{},day} satisfies Checkpoint,true);
   setOpened(id);setAnswers({});
  }catch{setError("Could not save checkpoint.");}finally{setBusy(false);}
 }
 async function saveDraft(next:Record<string,string>){
  if(!current||busy)return;
  setAnswers(next);
  try{await putLearning(uid,"draft",current.id,{...current.data,answers:next});}catch{setError("Draft could not be saved.");}
 }
 async function submit(){
  if(!current||busy)return;
  setBusy(true);setError("");
  try{
   const submittedDay = studyDay();
   const evidence = items.map(q => ({
    id: "study-checkpoint-evidence:" + current.id + ":" + q.id,
    data: { type: "study-evidence", grade: 12, day: submittedDay, session: current.id,
     question: q.id, skill: q.category as StudyEvidence["skill"], unit: studyUnit(q),
     matched: studyMatch(q, answers[q.id] ?? ""), assisted: false, answer: answers[q.id] ?? "" } satisfies StudyEvidence,
   }));
   const matched = evidence.filter(row => row.data.matched).length;
   await saveCheckpointSubmission(uid, [
    ...evidence,
    { id: current.id, data: { ...current.data, answers, matched, day: submittedDay } satisfies Checkpoint },
   ]);
   setOpened(null);
  }catch{setError("Could not save checkpoint. Retry.");}finally{setBusy(false);}
 }
 if(!records.ready)return <p>Loading assessments…</p>;
 if(records.error)return <p role="alert">Saved assessments unavailable.</p>;
 return <section className="space-y-3">
 <h3 className="font-semibold capitalize">{label} knowledge checkpoint</h3>
 <p className="text-sm text-muted-foreground">Reviewed questions from learned objectives only. This is not a full official examination.</p>
 {opened&&current?<><Button variant="outline" disabled={busy} onClick={()=>setOpened(null)}><ArrowLeft className="size-4"/> Back to assessments</Button>{items.map(q=><article key={q.id} className="rounded-xl border p-3 space-y-2"><Question q={q}/><textarea aria-label="Answer" className="w-full rounded border bg-background p-2" disabled={busy} value={answers[q.id]??""} onChange={e=>setAnswers(a=>({...a,[q.id]:e.target.value}))} onBlur={()=>void saveDraft(answers)}/></article>)}<Button disabled={busy||items.some(q=>!answers[q.id]?.trim())} onClick={()=>void submit()}>Submit checkpoint</Button></>:<>
 {latest&&<p className="rounded-xl border p-3">Latest result: {latest.data.matched}/{latest.data.items.length} matched suggested answers</p>}
 <p className="text-sm">{pool.length} unused questions from learned objectives.</p>
 <Button disabled={busy||(!pending&&(!ready||pool.length<5))} onClick={()=>void startCheckpoint()}>{pending?"Resume checkpoint":"Start checkpoint"}</Button>
 {!pending&&!ready&&<p className="text-sm">The next checkpoint is available after the learning interval.</p>}
 {!pending&&pool.length<5&&<p className="text-sm">Not enough unused reviewed questions. Continue learning; no unlearned content will be added.</p>}
 {history.filter(r=>typeof r.data.matched==="number").slice(0,6).map(r=><p key={r.id} className="text-sm">{r.data.day} · {r.data.matched}/{r.data.items.length} matched</p>)}
 </>}{error&&<p role="alert" className="text-destructive">{error}</p>}</section>;
}

function ExamCoverage({coverage,onSelect}:{coverage:ReturnType<typeof examCoverage>;onSelect?:(id:string)=>void}){return <div className="space-y-2 py-2">{coverage.map(c=><div key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-2 text-sm"><span>{c.id} · {c.label}</span><span className="text-muted-foreground">{c.attempted?c.matched+"/"+c.attempted+" saved matches":c.lastDay?"Practised · not scored":"Not assessed"} {onSelect&&<Button size="sm" variant="ghost" onClick={()=>onSelect(c.id)}>Open</Button>}</span></div>)}<p className="text-xs text-muted-foreground">Practice coverage is not an official exam score. Writing requires feedback and assessment.</p></div>;}
