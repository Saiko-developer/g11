import {useState} from "react";
import {ResultView} from "@/components/PaperSubmission";
import type {GradeResult} from "@/routes/api/grade-exam";
import {Link} from "@tanstack/react-router";
import {ArrowLeft,BookOpenCheck,ChevronRight,Files,FolderOpen,GraduationCap,ChartNoAxesCombined} from "lucide-react";
import {Button} from "@/components/ui/button";
import {PracticePageGuide} from "@/components/PracticePageGuide";
import {AccountExamPapers} from "@/components/SavedExamPapers";
import {Grade12PracticeHub} from "./Grade12PracticeHub";
import {useAuth} from "@/components/AuthGate";
import {useLearningRecords} from "@/lib/use-learning";
import {isSavedExam,type SavedExam} from "@/lib/offline-exams";
import {savedExamLink} from "@/lib/saved-exams";

type View="home"|"sections"|"mistakes"|"history"|"results"|"topics";
type Result={paper_id?:string;result?:(GradeResult&{examPaperId?:string});score?:number|null;total_marks?:number|null;created_at?:string};
const resultPaperId=(r:Result)=>r.paper_id??r.result?.examPaperId??"";
const cards=[
 {id:"sections",title:"Past Questions",description:"Practise real examination questions by section.",Icon:Files},
 {id:"history",title:"My Papers & Practice Sets",description:"Continue saved examinations and practice sessions.",Icon:FolderOpen},
 {id:"mistakes",title:"Mistake Notebook",description:"Review mistakes and strengthen weak areas.",Icon:BookOpenCheck},
 {id:"results",title:"Exam Results",description:"Review your saved examination results.",Icon:ChartNoAxesCombined}
] as const;
function Results({grade}:{grade:10|11|12}){
 const {account,sync}=useAuth();
 const results=useLearningRecords<Result>(account?.id,"result");
 const papers=useLearningRecords<SavedExam>(account?.id,"paper");
 const gradePapers=papers.records.map(r=>r.data).filter(isSavedExam).filter(p=>(savedExamLink({...p,grade:p.paper.grade,configKey:p.paper.configKey}).search.grade??10)===grade);
 const byId=new Map(gradePapers.map(p=>[p.id,p]));
 const date=(r:typeof results.records[number])=>Date.parse(r.data.created_at??"")||r.updatedAt;
 const rows=results.records.filter(r=>r.data&&byId.has(resultPaperId(r.data))).sort((a,b)=>date(b)-date(a));
 const valid=(score:unknown,marks:unknown):boolean=>typeof score==="number"&&typeof marks==="number"&&Number.isFinite(score)&&Number.isFinite(marks)&&marks>0&&score>=0&&score<=marks;
 const scored=rows.flatMap(r=>{const score=r.data.score??r.data.result?.score,total=r.data.total_marks??r.data.result?.totalMarks;return valid(score,total)?[{row:r,pct:100*score!/total!}]:[];});
 const sectionStats=new Map<string,{score:number;marks:number;attempts:number}>();
 for(const row of rows)for(const section of row.data.result?.sections??[]){if(!valid(section.score,section.marks))continue;const stat=sectionStats.get(section.id)??{score:0,marks:0,attempts:0};stat.score+=section.score;stat.marks+=section.marks;stat.attempts++;sectionStats.set(section.id,stat);}
 const breakdown=[...sectionStats].map(([id,s])=>({id,...s,pct:100*s.score/s.marks})).sort((a,b)=>a.pct-b.pct);
 const weak=breakdown[0];
 const avg=scored.length?Math.round(scored.reduce((n,r)=>n+r.pct,0)/scored.length):null;
 const best=scored.length?Math.round(Math.max(...scored.map(r=>r.pct))):null;
 const trend=scored.slice(0,10).reverse();
 if(!account)return <p>Sign in to view your results.</p>;
 if(results.error||papers.error)return <p role="alert">Could not load saved results.</p>;
 if(!results.ready||!papers.ready)return <p role="status">Loading results…</p>;
 return <div className="space-y-4">
 {!sync.prepared&&<p role="status" className="text-xs text-muted-foreground">Saved results may still be syncing.</p>}
 {rows.length===0?<p className="text-sm text-muted-foreground">No linked Grade {grade} exam results available yet. Complete an AI Mock Exam to build your result history.</p>:<>
 <div className="grid grid-cols-3 gap-2">{[["Attempts",rows.length],["Average",avg===null?"—":avg+"%"],["Best",best===null?"—":best+"%"]].map(([label,value])=><div key={label} className="rounded-xl border bg-card p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="text-xl font-semibold text-primary">{value}</p></div>)}</div>
 {trend.length>0&&<section className="rounded-xl border bg-card p-4 space-y-3"><h3 className="font-semibold">Recent exam scores</h3><div className="flex h-28 items-end gap-2" aria-label="Recent normalized examination scores">{trend.map(({row,pct})=><div key={row.id} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1 h-full"><span className="text-[10px]">{Math.round(pct)}%</span><div className="w-full max-w-10 rounded-t bg-primary/70" style={{height:pct*0.75+"%"}}/></div>)}</div><p className="text-xs text-muted-foreground">Oldest to newest · full and custom exams may differ in difficulty.</p></section>}
 {breakdown.length>0&&<section className="rounded-xl border bg-card p-4 space-y-3"><h3 className="font-semibold">Section performance</h3>{breakdown.map(s=><div key={s.id} className="space-y-1"><div className="flex items-center justify-between gap-2 text-sm"><span>Section {s.id}</span><span>{Math.round(s.pct)}%</span></div><progress className="h-2 w-full" max={100} value={s.pct}/><p className="text-xs text-muted-foreground">{s.score} / {s.marks} marks across {s.attempts} graded section results</p></div>)}{weak&&<p className="text-sm text-muted-foreground">Review Section {weak.id} first based on your available graded results. {grade===12?"Use Past Questions or Mistake Notebook to practise.":"Use By Unit or Mixed Units to practise."}</p>}</section>}
 <p className="text-xs text-muted-foreground">These results reflect saved AI-graded exams, not an official examination prediction. Missing section scores are not treated as zero.</p>
 <h3 className="font-semibold">Exam history</h3>{rows.map(r=>{const p=byId.get(resultPaperId(r.data))!;const link=savedExamLink({...p,grade:p.paper.grade,configKey:p.paper.configKey});return <details key={r.id} className="rounded-xl border bg-card p-3"><summary className="cursor-pointer"><span className="font-medium">{p.paper.title}</span><span className="ml-2 text-sm font-semibold text-primary">{r.data.score??r.data.result?.score??"—"} / {r.data.total_marks??r.data.result?.totalMarks??"—"}</span><span className="block text-xs text-muted-foreground">{new Date(date(r)).toLocaleDateString()}</span></summary><ResultView r={r.data.result} score={r.data.score} total={r.data.total_marks}/><Link {...link} search={{...link.search,origin:grade===12?"grade12":undefined}} className="mt-3 inline-block text-sm font-medium text-primary">Open exam paper</Link></details>;})}
 </>}
 </div>;
}
export function ExamCenter({grade=12,initialPage,agentCount,agentUnit}:{grade?:10|11|12;initialPage?:"mistakes"|"old"|"topics";agentCount?:number;agentUnit?:number}){
 const [view,setView]=useState<View>(initialPage==="old"?"sections":initialPage??(agentCount?"topics":"home"));
 const [savedTab,setSavedTab]=useState<"papers"|"sets">("papers");
 const home=()=>setView("home");
 const visibleCards=grade===12?cards:cards.filter(c=>c.id==="history"||c.id==="results");
 const cardClass="flex w-full items-center gap-3 rounded-xl border bg-card p-4 text-left hover:border-primary";
 return <section className="space-y-3">
 <div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2">{(view==="history"||view==="results")&&<Button size="icon" variant="ghost" aria-label="Back to Exam" onClick={home}><ArrowLeft className="size-4"/></Button>}{view!=="sections"&&view!=="home"&&<h2 className="text-lg font-semibold">{view==="history"?(grade===12?"My Papers & Practice Sets":"My Exam Papers"):view==="results"?"Exam Results":"Exam"}</h2>}</div><PracticePageGuide key={view} page="exam" grade={grade}/></div>
 {view==="home"?<><p className="text-sm text-muted-foreground">Prepare for your examination and test your abilities.</p>{grade!==12&&<Link to="/exam-builder" search={{grade}} className={cardClass}><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><GraduationCap className="size-5"/></span><span className="min-w-0 flex-1"><span className="block font-semibold">AI Mock Exam</span><span className="block text-sm text-muted-foreground">Generate a full or custom examination.</span></span><ChevronRight className="size-4 text-muted-foreground"/></Link>}{visibleCards.map(({id,title,description,Icon},i)=><div key={id} className="space-y-3"><button type="button" className={cardClass} onClick={()=>{setSavedTab("papers");setView(id);}}><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="size-5"/></span><span className="min-w-0 flex-1"><span className="block font-semibold">{grade!==12&&id==="history"?"My Exam Papers":title}</span><span className="block text-sm text-muted-foreground">{grade!==12&&id==="history"?"Continue saved examinations.":description}</span></span><ChevronRight className="size-4 text-muted-foreground"/></button>{grade===12&&i===0&&<Link to="/exam-builder" search={{grade:12,origin:"grade12"}} className={cardClass}><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><GraduationCap className="size-5"/></span><span className="min-w-0 flex-1"><span className="block font-semibold">AI Mock Exam</span><span className="block text-sm text-muted-foreground">Generate a full or custom examination.</span></span><ChevronRight className="size-4 text-muted-foreground"/></Link>}</div>)}</>:view==="history"&&grade!==12?<AccountExamPapers grade={grade} initiallyOpen/>:view==="history"?<><div role="group" aria-label="Saved exam type" className="grid grid-cols-2 gap-1 rounded-lg border bg-card p-1">{(["papers","sets"] as const).map(v=><Button key={v} size="sm" variant={savedTab===v?"default":"ghost"} aria-pressed={savedTab===v} onClick={()=>setSavedTab(v)}>{v==="papers"?"Exam Papers":"Practice Sets"}</Button>)}</div>{savedTab==="papers"?<AccountExamPapers grade={12} origin="grade12" initiallyOpen/>:<Grade12PracticeHub initialPage="history" onReturn={home} embeddedHistory/>}</>:view==="results"?<Results grade={grade}/>:<Grade12PracticeHub key={view} initialPage={view} agentCount={agentCount} agentUnit={agentUnit} onReturn={home}/>}
 </section>;
}
