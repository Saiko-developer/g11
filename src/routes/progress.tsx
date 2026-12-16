import { SavedGrammarLessons } from "@/components/SavedGrammarLessons";
import { SavedExamPapers } from "@/components/SavedExamPapers";
import { CompletionRing, LessonSkillLink } from "@/components/lesson/LessonCompletion";
import { lessonSkills, useLessonCompletions } from "@/lib/lessonCompletion";
import { UnitProgressSummary } from "@/components/classroom/UnitProgressSummary";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { StudentDetailWorkspace, validateWorkspaceGrade, useWorkspaceGrade } from "@/components/StudentDetailWorkspace";
import { StudentProgress } from "@/components/StudentProgress";
import { useState } from "react";
import { useLearningRecords } from "@/lib/use-learning";
import { completedRevisionUnits } from "@/lib/mixed-unit-revision";
import { studyEvidence, studyDay } from "@/lib/personal-learning-engine";
import { learningSummary } from "@/lib/shared-learning-memory";
import { SYLLABUS } from "@/data/syllabus";
import { G11_SYLLABUS } from "@/data/grade11/syllabus";
import { grade12Units } from "@/data/grade12/syllabus";
import { BookOpen, CheckCircle2, ChartNoAxesColumn, ChevronRight, History, FolderOpen, Users } from "lucide-react";
import { useAuth } from "@/components/AuthGate";
import { TeacherRequestCard } from "@/components/TeacherRequest";

export const Route = createFileRoute("/progress")({
  validateSearch: validateWorkspaceGrade,
  head: () => ({
    meta: [
      { title: "My Progress | Sayar Owl Academy" },
      { name: "description", content: "See all your practice results and mock exam scores in one place." },
      { property: "og:title", content: "My Progress — Sayar Owl Academy" },
      { property: "og:description", content: "Your Grade 10, 11 and 12 English learning progress and history." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProgressPage,
});

type Grade=10|11|12;
type Tab="overview"|"history"|"saved"|"classroom";
const tabs=[{id:"overview",label:"Overview",Icon:ChartNoAxesColumn},{id:"history",label:"History",Icon:History},{id:"saved",label:"Saved resources",Icon:FolderOpen},{id:"classroom",label:"Classrooms",Icon:Users}] as const;
function ProgressPage(){
 const {account,session,ready}=useAuth();
 const remembered=useWorkspaceGrade();
 const navigate=useNavigate();
 const grade=remembered;
 const [tab,setTab]=useState<Tab>("overview");
 if(!grade)return <p role="status" className="p-4 text-sm text-muted-foreground">Loading workspace…</p>;
 return <div className="min-h-screen bg-background text-foreground"><StudentDetailWorkspace grade={grade} tab="study" title="My Progress" popup><main className="mx-auto w-full min-w-0 max-w-5xl space-y-4">
 <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold tracking-tight">My Progress</h1><p className="text-sm text-muted-foreground">Track your learning and keep improving.</p></div><div role="group" aria-label="Select grade" className="flex gap-1 rounded-xl border bg-card p-1">{([10,11,12] as const).map(g=><button key={g} type="button" aria-pressed={grade===g} onClick={()=>void navigate({to:"/progress",search:{grade:g}})} className={"rounded-lg px-3 py-2 text-sm font-semibold "+(grade===g?"bg-primary text-primary-foreground":"hover:bg-muted")}>{g}</button>)}</div></header>
 {!ready?<p role="status" className="text-sm text-muted-foreground">Restoring your account…</p>:!account?<p className="rounded-xl border bg-card p-4">Sign in to view your learning progress.</p>:<>
 <nav aria-label="Progress views" className="grid grid-cols-2 gap-1 rounded-xl border bg-card p-1 sm:grid-cols-4">{tabs.map(({id,label,Icon})=><button key={id} type="button" aria-current={tab===id?"page":undefined} onClick={()=>setTab(id)} className={"flex min-h-11 items-center justify-center gap-2 rounded-lg px-2 text-xs font-semibold sm:text-sm "+(tab===id?"bg-primary/10 text-primary":"hover:bg-muted")}><Icon className="size-4 shrink-0"/>{label}</button>)}</nav>
 {tab==="overview"?<ProgressOverview key={account.id+":"+grade} uid={account.id} grade={grade}/>:tab==="history"?<section className="space-y-3"><p className="text-sm text-muted-foreground">Original account-wide exam, classroom and practice history. Includes all grades and older records.</p><StudentProgress key={account.id} userId={account.id} showSavedPaperLinks/></section>:tab==="saved"?<section className="space-y-3"><p className="text-sm text-muted-foreground">All your saved exam papers and grammar lessons.</p><SavedExamPapers key={account.id+":papers"} userId={account.id}/><SavedGrammarLessons key={account.id+":grammar"} userId={account.id}/></section>:<section className="space-y-3"><Link to="/classrooms" search={{grade}} className="flex items-center justify-between rounded-xl border bg-card p-4 font-semibold">Open classrooms <ChevronRight className="size-4"/></Link>{grade===10&&<UnitProgressSummary key={account.id} userId={account.id}/>} {session&&<TeacherRequestCard userId={account.id}/>}<p className="text-sm text-muted-foreground">Classroom assignments and exam results are also available in History.</p></section>}
 </>}
 </main></StudentDetailWorkspace></div>;
}
function ProgressOverview({uid,grade}:{uid:string;grade:Grade}){
 const {sync}=useAuth();
 const {rows:lessonRows}=useLessonCompletions();
 const attempts=useLearningRecords<unknown>(uid,"attempt");
 const completions=useLearningRecords<unknown>(uid,"completion");
 const drafts=useLearningRecords<unknown>(uid,"draft");
 const units=grade===12?grade12Units.map(u=>({number:u.number,title:u.title})):(grade===10?SYLLABUS:G11_SYLLABUS).flatMap(u=>u.type==="unit"?[{number:u.number,title:u.title}]:[]);
 // Count only identifiable, objectively checked answers. Writing and unclassified
 // legacy responses remain visible in the original History, not in a score.
 const scoredAttempts=attempts.records.filter(r=>{
  const a=r.data as {grade?:number;reviewRequired?:boolean;skill?:string;scope?:string;question?:string;correct?:boolean}|null;
  if(!a||a.grade!==grade||a.reviewRequired||typeof a.correct!=="boolean"||typeof a.skill!=="string"||typeof a.scope!=="string"||typeof a.question!=="string")return false;
  if(["reading","grammar","vocabulary"].includes(a.skill))return true;
  if(a.skill==="practice")return /^source-v2:(10|11|12):\d+:(grammar|reading|vocabulary):/.test(a.question);
  return false;
 });
 const guided=grade===12?studyEvidence(drafts.records).filter(e=>!e.assisted&&Number.isInteger(e.unit)&&e.unit>=1&&e.unit<=12):[];
 const latest=new Map<string,typeof guided[number]>();
 for(const e of guided)latest.set(JSON.stringify([e.session,e.question]),e);
 const guidedRows=[...latest.values()].map(e=>({id:"guided:"+JSON.stringify([e.session,e.question]),updatedAt:0,data:{grade:12,unit:e.unit,skill:e.skill,scope:e.session,question:e.question,answer:e.answer??"",correct:e.matched}}));
 const evidence=learningSummary([...scoredAttempts,...guidedRows],completions.records).filter(r=>r.grade===grade);
 const completed=(unit:number,skill:string)=>lessonRows.some(r=>r.grade===grade&&r.unit===unit&&r.skill===skill)||evidence.some(r=>r.unit===unit&&r.skill===skill&&r.completed);
 const counts=units.map(u=>({...u,done:lessonSkills.filter(skill=>completed(u.number,skill)).length}));
 const total=units.length*lessonSkills.length;
 const done=counts.reduce((n,u)=>n+u.done,0);
 const scored=evidence.reduce((n,r)=>n+r.attempted,0),matched=evidence.reduce((n,r)=>n+r.matched,0);
 const skillStats=lessonSkills.map(skill=>{const rows=evidence.filter(r=>r.skill===skill);return {skill,attempted:rows.reduce((n,r)=>n+r.attempted,0),matched:rows.reduce((n,r)=>n+r.matched,0)};});
 const weak=skillStats.filter(r=>r.attempted>=3&&r.matched<r.attempted).sort((a,b)=>a.matched/a.attempted-b.matched/b.attempted)[0];
 const next=counts.find(u=>u.done<lessonSkills.length);
 const planUnits=grade===12?completedRevisionUnits(12,drafts.records,attempts.records,completions.records):[];
 const activeDays=new Map<string,number>();
 for(const row of [...attempts.records,...completions.records,...drafts.records.filter(r=>(r.data as {type?:string})?.type==="study-evidence")]){if((row.data as {grade?:number})?.grade!==grade||!Number.isFinite(row.updatedAt)||row.updatedAt<=0)continue;const d=studyDay(new Date(row.updatedAt));activeDays.set(d,(activeDays.get(d)??0)+1);}
 const recent=Array.from({length:7},(_,i)=>{const d=studyDay(new Date(Date.now()-(6-i)*86400000));return {day:d,count:activeDays.get(d)??0};});
 const failed=attempts.error||completions.error||drafts.error;
 const loading=!attempts.ready||!completions.ready||!drafts.ready;
 if(failed)return <p role="alert" className="rounded-xl border bg-card p-4 text-sm">Could not restore progress. Your stored records have not been changed. Reopen this page to retry.</p>;
 if(loading)return <p role="status" className="text-sm text-muted-foreground">Loading saved learning records…</p>;
 return <div className="space-y-4">
 {!sync.prepared&&<p className="text-xs text-muted-foreground">Showing available local records. Account synchronization may be incomplete.</p>}
 <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[{label:"Lessons completed",value:done+"/"+total,Icon:BookOpen},{label:"Units completed",value:counts.filter(u=>u.done===lessonSkills.length).length+"/"+units.length,Icon:CheckCircle2},{label:"Checked answers",value:scored,Icon:History},{label:"Answer matches",value:scored?Math.round(100*matched/scored)+"%":"—",Icon:ChartNoAxesColumn}].map(({label,value,Icon})=><div key={label} className="rounded-xl border bg-card p-4"><Icon className="mb-2 size-5 text-primary"/><p className="text-xl font-bold text-primary">{value}</p><p className="text-xs text-muted-foreground">{label}</p></div>)}</div>
 <section className="rounded-xl border bg-card p-4 space-y-3"><div className="flex items-center justify-between gap-2"><h2 className="font-semibold">Textbook progress</h2><span className="text-sm font-medium text-primary">{total?Math.round(done/total*100):0}%</span></div><progress className="h-2 w-full" max={Math.max(1,total)} value={done}/><div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{counts.map(u=><LessonSkillLink key={u.number} grade={grade} unit={u.number} skill={lessonSkills.find(skill=>!completed(u.number,skill))} className="flex items-center gap-2 rounded-lg border p-3 hover:border-primary"><div className="min-w-0 flex-1"><p className="text-xs font-semibold">Unit {u.number}</p><p className="truncate text-xs text-muted-foreground">{u.title}</p></div><CompletionRing count={u.done}/></LessonSkillLink>)}</div></section>
 {grade===12&&<section className="rounded-xl border bg-card p-4 space-y-2"><h2 className="font-semibold">Connected study progress</h2><p className="text-sm">{planUnits.length}/12 units eligible for completed-unit revision</p><progress className="h-2 w-full" max={12} value={planUnits.length}/><p className="text-xs text-muted-foreground">Based on recorded textbook completion or completed connected study objectives and related practice. Not a mastery certificate.</p><Link to="/grade-12" search={{area:"study"}} className="text-sm text-primary underline">Continue Today</Link></section>}
 <section className="rounded-xl border bg-card p-4 space-y-2"><h2 className="font-semibold">Last seven days</h2><p className="text-xs text-muted-foreground">Saved learning records by last update date, not minutes studied.</p>{recent.map(d=><div key={d.day} className="flex items-center gap-3 text-xs"><span className="w-24">{d.day}</span><progress className="h-2 flex-1" max={Math.max(1,...recent.map(x=>x.count))} value={d.count}/><span>{d.count}</span></div>)}</section>
 <section className="rounded-xl border bg-card p-4 space-y-3"><h2 className="font-semibold">Learning analysis</h2>{skillStats.map(r=><div key={r.skill} className="space-y-1"><div className="flex items-center justify-between text-sm"><span className="capitalize">{r.skill}</span><span className="text-muted-foreground">{r.attempted?r.matched+"/"+r.attempted+" matched":"Not assessed"}</span></div>{r.attempted>0&&<progress className="h-2 w-full" max={r.attempted} value={r.matched}/>}</div>)}<p className="text-xs text-muted-foreground">Recorded answer matching is not an official examination score. Includes identifiable reading, vocabulary and grammar practice plus independent Grade 12 study answers. Writing, unclassified answers and other records remain in History; unassessed skills are not scored.</p></section>
 <section className="rounded-xl border bg-primary/5 p-4 space-y-2"><h2 className="font-semibold">Recommended next step</h2><p className="text-sm">{weak?"Review "+weak.skill+" based on your saved practice answers.":next?"Continue Unit "+next.number+" — "+next.title+".":"Review previously learned units and try a mock exam."}</p>{next&&<LessonSkillLink grade={grade} unit={next.number} skill={lessonSkills.find(skill=>!completed(next.number,skill))} className="inline-block text-sm font-semibold text-primary underline">Continue learning</LessonSkillLink>}</section>
 </div>;
}
