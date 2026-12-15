import {useState} from "react";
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
type Result={paper_id?:string;result?:{examPaperId?:string};score?:number|null;total_marks?:number|null;created_at?:string};
const resultPaperId=(r:Result)=>r.paper_id??r.result?.examPaperId??"";
const cards=[
 {id:"sections",title:"Past Questions",description:"Practise real examination questions by section.",Icon:Files},
 {id:"history",title:"My Papers & Practice Sets",description:"Continue saved examinations and practice sessions.",Icon:FolderOpen},
 {id:"mistakes",title:"Mistake Notebook",description:"Review mistakes and strengthen weak areas.",Icon:BookOpenCheck},
 {id:"results",title:"Exam Results",description:"Review your saved examination results.",Icon:ChartNoAxesCombined}
] as const;
function Results(){
 const {account}=useAuth();
 const results=useLearningRecords<Result>(account?.id,"result");
 const papers=useLearningRecords<SavedExam>(account?.id,"paper");
 const gradePapers=papers.records.map(r=>r.data).filter(isSavedExam).filter(p=>(savedExamLink(p).search.grade??10)===12);
 const byId=new Map(gradePapers.map(p=>[p.id,p]));
 const rows=results.records.filter(r=>r.data&&byId.has(resultPaperId(r.data))).sort((a,b)=>b.updatedAt-a.updatedAt);
 if(!account)return <p>Sign in to view your results.</p>;
 if(results.error||papers.error)return <p role="alert">Could not load saved results.</p>;
 if(!results.ready||!papers.ready)return <p role="status">Loading results…</p>;
 return <div className="space-y-2">{rows.length===0?<p className="text-sm text-muted-foreground">No linked Grade 12 exam results available yet. Open a saved exam paper to review its submission history.</p>:rows.map(r=>{const p=byId.get(resultPaperId(r.data))!;const link=savedExamLink(p);return <Link key={r.id} {...link} search={{...link.search,origin:"grade12"}} className="flex items-center justify-between gap-3 rounded-xl border bg-card p-3"><div><p className="font-medium">{p.paper.title}</p><p className="text-xs text-muted-foreground">{r.data.created_at?new Date(r.data.created_at).toLocaleDateString():new Date(r.updatedAt).toLocaleDateString()}</p></div><span className="text-sm font-semibold text-primary">{typeof r.data.score==="number"&&typeof r.data.total_marks==="number"?r.data.score+" / "+r.data.total_marks:"View result"}</span></Link>;})}</div>;
}
export function ExamCenter({initialPage,agentCount,agentUnit}:{initialPage?:"mistakes"|"old"|"topics";agentCount?:number;agentUnit?:number}){
 const [view,setView]=useState<View>(initialPage==="old"?"sections":initialPage??(agentCount?"topics":"home"));
 const [savedTab,setSavedTab]=useState<"papers"|"sets">("papers");
 const home=()=>setView("home");
 const cardClass="flex w-full items-center gap-3 rounded-xl border bg-card p-4 text-left hover:border-primary";
 return <section className="space-y-3">
 <div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2">{(view==="history"||view==="results")&&<Button size="icon" variant="ghost" aria-label="Back to Exam" onClick={home}><ArrowLeft className="size-4"/></Button>}{view!=="sections"&&view!=="home"&&<h2 className="text-lg font-semibold">{view==="history"?"My Papers & Practice Sets":view==="results"?"Exam Results":"Exam"}</h2>}</div><PracticePageGuide key={view} page="exam" grade={12}/></div>
 {view==="home"?<><p className="text-sm text-muted-foreground">Prepare for your examination and test your abilities.</p>{cards.map(({id,title,description,Icon},i)=><div key={id} className="space-y-3"><button type="button" className={cardClass} onClick={()=>{setSavedTab("papers");setView(id);}}><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="size-5"/></span><span className="min-w-0 flex-1"><span className="block font-semibold">{title}</span><span className="block text-sm text-muted-foreground">{description}</span></span><ChevronRight className="size-4 text-muted-foreground"/></button>{i===0&&<Link to="/exam-builder" search={{grade:12,origin:"grade12"}} className={cardClass}><span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><GraduationCap className="size-5"/></span><span className="min-w-0 flex-1"><span className="block font-semibold">AI Mock Exam</span><span className="block text-sm text-muted-foreground">Generate a full or custom examination.</span></span><ChevronRight className="size-4 text-muted-foreground"/></Link>}</div>)}</>:view==="history"?<><div role="group" aria-label="Saved exam type" className="grid grid-cols-2 gap-1 rounded-lg border bg-card p-1">{(["papers","sets"] as const).map(v=><Button key={v} size="sm" variant={savedTab===v?"default":"ghost"} aria-pressed={savedTab===v} onClick={()=>setSavedTab(v)}>{v==="papers"?"Exam Papers":"Practice Sets"}</Button>)}</div>{savedTab==="papers"?<AccountExamPapers grade={12} origin="grade12" initiallyOpen/>:<Grade12PracticeHub initialPage="history" onReturn={home} embeddedHistory/>}</>:view==="results"?<Results/>:<Grade12PracticeHub key={view} initialPage={view} agentCount={agentCount} agentUnit={agentUnit} onReturn={home}/>}
 </section>;
}
