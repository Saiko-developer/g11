import { Grade12Learning } from "@/components/Grade12Learning";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, CalendarDays, ClipboardCheck, PenLine, Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useAuth } from "@/components/AuthGate";
import { subscribeLearning } from "@/lib/offline-learning";
import { profileSections as sections, initialProfile as initial, type Profile, loadStudyProfile, saveStudyProfile } from "@/lib/personal-study-profile";

export type StudyTab = "study" | "learn" | "practice" | "exam";
export const studyTabs = [
  { id: "study", label: "My Study", Icon: CalendarDays },
  { id: "learn", label: "Learn", Icon: BookOpen },
  { id: "practice", label: "Practice", Icon: PenLine },
  { id: "exam", label: "Exams", Icon: ClipboardCheck },
] as const;
const tile = "flex min-h-11 items-center justify-center gap-1 rounded-lg px-1 py-2 text-xs font-semibold sm:text-sm";
export function StudyNavigation({ tab, onChange }: { tab: StudyTab; onChange: (tab: StudyTab) => void }) {
  return <nav aria-label="Learning areas" className="grid w-full min-w-0 grid-cols-4 gap-1 rounded-xl border bg-card p-1">{studyTabs.map(({id,label,Icon}) => <button key={id} type="button" aria-current={tab===id?"page":undefined} onClick={()=>{if(tab!==id)onChange(id);}} className={tile+" min-w-0 whitespace-nowrap flex-col sm:flex-row focus-visible:outline-2 focus-visible:outline-primary "+(tab===id?"bg-primary text-primary-foreground":"hover:bg-muted")}><Icon aria-hidden="true" className="size-4 shrink-0"/>{label}</button>)}</nav>;
}
type StudyView = "today"|"roadmap"|"weekly"|"monthly"|"revision"|"analysis";
const StudyLayoutContext = createContext<{view:StudyView; setView:(view:StudyView)=>void; editRequest:number}|null>(null);
const viewNames = ["today","roadmap","weekly","monthly","revision","analysis"] as const;
export function StudentLearningLayout({grade,tab,onChange,studyFrom,children}:{grade:10|11|12;tab:StudyTab;onChange:(tab:StudyTab)=>void;studyFrom?:"today"|"roadmap";children:ReactNode}) {
 const [view,setView]=useState<StudyView>(studyFrom==="roadmap"&&grade===12?"roadmap":"today");
 const [collapsed,setCollapsed]=useState(false),[mobileOpen,setMobileOpen]=useState(false),[editRequest,setEditRequest]=useState(0);
 useEffect(()=>{if(studyFrom)setView(studyFrom==="roadmap"&&grade===12?"roadmap":"today");},[studyFrom,grade]);
 const choose=(next:StudyTab)=>{onChange(next);setMobileOpen(false);};
 const gradeClass=(n:number)=>"rounded-md px-2 py-2 text-xs font-semibold "+(grade===n?"bg-primary text-primary-foreground":"hover:bg-muted");
 return <StudyLayoutContext.Provider value={{view,setView,editRequest}}>
 <div className={"grid min-w-0 items-start gap-4 lg:gap-6 "+(collapsed?"lg:grid-cols-[4.5rem_minmax(0,1fr)]":"lg:grid-cols-[14rem_minmax(0,1fr)]")}>
 <aside className="min-w-0 rounded-xl border bg-card p-2 lg:sticky lg:top-16">
 <div className="flex items-center justify-between gap-2 p-2">
 <span className={collapsed?"lg:sr-only font-semibold":"font-semibold"}>Grade {grade} English</span>
 <button type="button" className="rounded-md p-2 hover:bg-muted lg:hidden" aria-label="Toggle learning menu" aria-expanded={mobileOpen} onClick={()=>setMobileOpen(v=>!v)}><Menu className="size-5"/></button>
 <button type="button" className="hidden rounded-md p-2 hover:bg-muted lg:block" aria-label={collapsed?"Expand sidebar":"Collapse sidebar"} aria-expanded={!collapsed} onClick={()=>setCollapsed(v=>!v)}>{collapsed?<PanelLeftOpen className="size-5"/>:<PanelLeftClose className="size-5"/>}</button>
 </div>
 <div className={(mobileOpen?"block":"hidden")+" space-y-3 lg:block"}>
 <nav aria-label="Choose grade" className={"grid gap-1 "+(collapsed?"lg:grid-cols-1":"grid-cols-3")}>
 <Link to="/" aria-current={grade===10?"page":undefined} className={gradeClass(10)}>10</Link>
 <Link to="/grade-11" aria-current={grade===11?"page":undefined} className={gradeClass(11)}>11</Link>
 <Link to="/grade-12" search={{}} aria-current={grade===12?"page":undefined} className={gradeClass(12)}>12</Link>
 </nav>
 <nav aria-label="Learning areas" className="space-y-1">{studyTabs.map(({id,label,Icon})=><div key={id}>
 <button type="button" title={label} aria-label={label} aria-current={tab===id?"page":undefined} onClick={()=>choose(id)} className={"flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold "+(collapsed?"lg:justify-center ":"")+(tab===id?"bg-primary text-primary-foreground":"hover:bg-muted")}><Icon className="size-4 shrink-0"/><span className={collapsed?"lg:sr-only":""}>{label}</span></button>
 {id==="study"&&tab==="study"&&<div className={"mt-1 grid gap-1 "+(collapsed?"":"pl-4")}>{viewNames.filter(v=>grade===12||v!=="roadmap").map(v=><button key={v} type="button" title={v} aria-label={v} aria-current={view===v?"page":undefined} onClick={()=>{setView(v);setMobileOpen(false);}} className={"min-h-9 rounded-md px-2 text-left text-xs font-medium capitalize "+(view===v?"bg-primary/10 text-primary":"hover:bg-muted")}>{collapsed?<><span className="lg:hidden">{v}</span><span aria-hidden="true" className="hidden lg:block">{({today:"T",roadmap:"Rd",weekly:"W",monthly:"M",revision:"Rv",analysis:"A"})[v]}</span></>:v}</button>)}</div>}
 </div>)}</nav>
 {tab==="study"&&<button type="button" onClick={()=>{setEditRequest(n=>n+1);setMobileOpen(false);}} className="w-full rounded-md border p-2 text-xs font-medium hover:bg-muted" aria-label="Edit learning profile">{collapsed?"Profile":"Edit profile"}</button>}
 </div></aside>
 <div className="min-w-0 space-y-3"><h1 className="text-xl font-bold capitalize sm:text-2xl">{tab==="study"?view==="today"?"Today's learning":view:studyTabs.find(t=>t.id===tab)?.label}</h1>{children}</div>
 </div></StudyLayoutContext.Provider>;
}
export function StudyPanel({ grade, revision, onLearn, onPractice, onExam, studyTask, studyFrom }: { grade: 10|11|12; studyTask?:string; studyFrom?:"today"|"roadmap"; revision?: ReactNode; onLearn:()=>void; onPractice:()=>void; onExam:()=>void }) {
  const {account,ready}=useAuth();
  if(!ready)return <section role="status" className="min-h-40 rounded-xl border bg-card p-4 text-sm text-muted-foreground">Restoring your account…</section>;
  return <ProfilePanel key={account?.id??"guest"} uid={account?.id} grade={grade} studyTask={studyTask} studyFrom={studyFrom} revision={revision} onLearn={onLearn} onPractice={onPractice} onExam={onExam}/>;
}
function ProfilePanel({uid,grade,revision,onLearn,onPractice,onExam,studyTask,studyFrom}:{uid?:string;grade:10|11|12;studyTask?:string;studyFrom?:"today"|"roadmap";revision?:ReactNode;onLearn:()=>void;onPractice:()=>void;onExam:()=>void}){
  const [profile,setProfile]=useState<Profile>(initial),[ready,setReady]=useState(false),[editing,setEditing]=useState(true),[error,setError]=useState(""),[saving,setSaving]=useState(false);
  const layout=useContext(StudyLayoutContext);
  const [localTab,setTab]=useState<StudyView>(grade===12&&studyFrom==="roadmap"?"roadmap":"today");
  const tab=layout?.view??localTab;
  const editRequest=layout?.editRequest??0;
  const {sync,session}=useAuth();
  const [found,setFound]=useState(false),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
  const [cloudChecked,setCloudChecked]=useState(false);
  const manualEdit=useRef(false);
  const seenEdit=useRef(editRequest);
  useEffect(()=>{if(seenEdit.current!==editRequest){seenEdit.current=editRequest;manualEdit.current=true;setEditing(true);}},[editRequest]);
  useEffect(()=>{
    let alive=true,sequence=0;
    if(!uid){setReady(true);return;}
    const refresh=()=>{
      const version=++sequence;
      void loadStudyProfile(uid).then(p=>{
        if(!alive||version!==sequence)return;
        setFailed(false);
        if(p){
          if(!manualEdit.current){setProfile(old=>JSON.stringify(old)===JSON.stringify(p.profile)?old:p.profile);setEditing(false);}
          setFound(true);
        }
        setReady(true);
      },()=>{if(alive&&version===sequence){setFailed(true);setReady(true);}});
    };
    refresh();
    const unsubscribe=subscribeLearning(refresh);
    return()=>{alive=false;unsubscribe();};
  },[uid,retry]);
  useEffect(()=>{if(session&&sync.state==="idle"&&sync.prepared)setCloudChecked(true);},[session,sync.state,sync.prepared]);
  async function save(){if(!uid||saving)return;setSaving(true);setError("");try{const saved=await saveStudyProfile(uid,profile);manualEdit.current=false;setProfile(saved);setFound(true);setEditing(false);}catch{setError("Could not save your profile. Please try again.");}finally{setSaving(false);}}
  const toggle=(field:"weak"|"focus",value:string)=>setProfile(p=>({...p,[field]:p[field].includes(value)?p[field].filter(s=>s!==value):[...p[field],value]}));
  if(!uid)return <section className="rounded-xl border bg-card p-4 space-y-2"><h2 className="font-semibold">My Study</h2><p className="text-sm text-muted-foreground">Sign in to save your learning profile. You can still browse lessons.</p><button className={tile+" bg-primary text-primary-foreground px-4"} onClick={onLearn}>Browse lessons</button></section>;
  if(!ready)return <section role="status" className="min-h-40 rounded-xl border bg-card p-4 text-sm text-muted-foreground">Loading your learning profile…</section>;
  if(!found&&failed)return <section className="rounded-xl border bg-card p-4 space-y-2"><p role="alert" className="text-sm text-destructive">Could not restore your learning profile. Your saved information has not been replaced.</p><button type="button" className={tile+" border px-3"} onClick={()=>setRetry(n=>n+1)}>Retry</button><button type="button" className={tile+" border px-3"} onClick={onLearn}>Browse lessons</button></section>;
  if(!found&&!cloudChecked)return <section role="status" className="min-h-40 rounded-xl border bg-card p-4 space-y-2"><h2 className="font-semibold">Restoring your learning profile</h2><p className="text-sm text-muted-foreground">{sync.state==="incomplete"||sync.state==="storage"?"Profile sync is incomplete. Reconnect to restore your account.": "Checking your account for a saved profile. Connect to the internet if this is your first visit on this device."}</p><button type="button" className={tile+" border px-3"} onClick={onLearn}>Browse lessons</button></section>;
  return <section className="space-y-3">
    {!layout&&<header><h2 className="text-xl font-bold">My Study</h2><p className="text-sm text-muted-foreground" lang="my">နေ့စဉ် သင်ယူပြီး တဖြည်းဖြည်း တိုးတက်လာစေဖို့</p></header>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    {editing?<form onSubmit={e=>{e.preventDefault();void save();}} className="space-y-4 rounded-xl border bg-card p-4">
      <h3 className="font-semibold">Your learning profile · Grade {grade}</h3>
      <p className="text-sm text-muted-foreground">Tell us a little about your learning. No entrance test is required.</p>
      {(["weak","focus"] as const).map(field=><fieldset key={field} className="space-y-2"><legend className="text-sm font-semibold">{field==="weak"?"Which sections feel difficult?":"Which sections would you like to focus on?"}</legend><div className="grid grid-cols-2 gap-2">{sections.map(s=><label key={s} className="flex min-h-11 items-center gap-2 rounded-lg border p-2 text-sm"><input type="checkbox" checked={profile[field].includes(s)} onChange={()=>toggle(field,s)}/>{s}</label>)}</div><p className="text-xs text-muted-foreground">Leave blank if you are not sure.</p></fieldset>)}
      <label className="block space-y-1 text-sm font-medium">How much have you learned?<select className="block w-full rounded-lg border bg-background p-2" value={profile.coverage} onChange={e=>setProfile(p=>({...p,coverage:e.target.value}))}><option value="">Not sure / prefer not to say</option><option value="new">Just starting</option><option value="some">Some lessons completed</option><option value="all">Whole syllabus covered</option></select></label>
      {grade!==12&&<label className="block space-y-1 text-sm font-medium">Daily study time<select className="block w-full rounded-lg border bg-background p-2" value={profile.minutes} onChange={e=>setProfile(p=>({...p,minutes:Number(e.target.value)}))}>{[15,30,60,90,120].map(n=><option key={n} value={n}>{n} minutes</option>)}</select></label>}
      <button disabled={saving} className={tile+" w-full bg-primary text-primary-foreground"} type="submit">{saving?"Saving…":"Save learning profile"}</button>
    </form>:<>
      {!layout&&<div className="rounded-xl border bg-card p-3 flex items-center justify-between gap-2"><span className="text-sm font-medium">Grade {grade} · {grade===12?"Learn at your own pace":profile.minutes+" min/day"}</span><button type="button" className="text-sm font-semibold text-primary" onClick={()=>{manualEdit.current=true;setEditing(true);}}>Edit profile</button></div>}
      {!layout&&<div className="grid grid-cols-3 gap-1 rounded-xl border bg-card p-1 sm:grid-cols-6">{(["today","roadmap","weekly","monthly","revision","analysis"] as const).filter(t=>grade===12||t!=="roadmap").map(t=><button key={t} type="button" aria-pressed={tab===t} onClick={()=>setTab(t)} className={tile+" capitalize "+(tab===t?"bg-primary text-primary-foreground":"hover:bg-muted")}>{t}</button>)}</div>}
      {tab==="revision"?<section className="space-y-3">{revision??<p>Use Practice to review previously learned exercises.</p>}</section>:grade===12?<Grade12Learning uid={uid} profile={profile} view={tab} studyTask={studyTask}/>:tab==="today"?<div className="space-y-3"><div className="rounded-xl border bg-card p-4 space-y-2"><h3 className="font-semibold">Today's learning</h3><p className="text-sm text-muted-foreground">Start with your selected focus: {profile.focus.join(", ")||"all sections"}. Continue practising other skills too.</p><div className="flex flex-wrap gap-2"><button type="button" onClick={onLearn} className={tile+" border px-3"}>Learn</button><button type="button" onClick={onPractice} className={tile+" border px-3"}>Practice</button></div><p className="text-xs text-muted-foreground">Automatic daily missions are not enabled yet.</p></div></div>:tab==="analysis"?<div className="rounded-xl border bg-card p-4 space-y-2"><h3 className="font-semibold">Learning analysis</h3><p className="text-sm text-muted-foreground">Your self-reported difficulties: {profile.weak.join(", ")||"Not identified yet"}. These are preferences, not assessed skill levels.</p><p className="text-sm text-muted-foreground">Assessment-based analysis is not enabled yet.</p></div>:<div className="rounded-xl border bg-card p-4 space-y-2"><h3 className="font-semibold">{tab==="weekly"?"Weekly":"Monthly"} learning and assessment</h3><p className="text-sm text-muted-foreground">Scheduled assessments will cover learned content once the learning engine is enabled. Existing exams remain available.</p><button type="button" onClick={onExam} className={tile+" border px-3"}>Browse exams</button></div>}
    </>}
    <p className="text-xs text-muted-foreground">Your learning profile is saved locally and synchronized with your account when connected.</p>
  </section>;
}
