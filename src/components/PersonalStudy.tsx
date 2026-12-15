import { Grade12Learning } from "@/components/Grade12Learning";
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, Calendar, CalendarDays, CalendarRange, ChartNoAxesColumn, ClipboardCheck, Map, Menu, ChevronLeft, ChevronRight, PenLine, RotateCcw, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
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
const studyViews = [
  { id: "today", label: "Today", Icon: CalendarDays },
  { id: "roadmap", label: "Roadmap", Icon: Map },
  { id: "weekly", label: "Weekly", Icon: CalendarRange },
  { id: "monthly", label: "Monthly", Icon: Calendar },
  { id: "revision", label: "Revision", Icon: RotateCcw },
  { id: "analysis", label: "Analysis", Icon: ChartNoAxesColumn },
] as const;

export function StudentLearningLayout({ grade, tab, onChange, studyFrom, children }: {
  grade: 10 | 11 | 12;
  tab: StudyTab;
  onChange: (tab: StudyTab) => void;
  studyFrom?: "today" | "roadmap";
  children: ReactNode;
}) {
  const [view, setView] = useState<StudyView>(studyFrom === "roadmap" && grade === 12 ? "roadmap" : "today");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [editRequest, setEditRequest] = useState(0);
  const [pendingProfileEdit, setPendingProfileEdit] = useState(false);
  useEffect(() => {
    if (tab === "study" && pendingProfileEdit) {
      setEditRequest((count) => count + 1);
      setPendingProfileEdit(false);
    }
  }, [tab, pendingProfileEdit]);
  const menuId = useId();
  const contentPane = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const pane = contentPane.current;
    if (pane && window.matchMedia("(min-width: 1024px)").matches) pane.scrollTop = 0;
  }, [tab, view]);

  useEffect(() => {
    if (studyFrom) setView(studyFrom === "roadmap" && grade === 12 ? "roadmap" : "today");
  }, [studyFrom, grade]);

  const choose = (next: StudyTab) => {
    if (next !== "study") setEditRequest(0);
    if (next !== tab) onChange(next);
    setMobileOpen(false);
  };
  const gradeClass = (n: number) =>
    "grid min-h-10 place-items-center rounded-lg text-xs font-semibold " +
    (grade === n ? "bg-primary text-primary-foreground" : "hover:bg-muted");
  const navItem = "flex h-10 min-h-10 w-full shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-left text-sm whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary";
  const iconAlignment = collapsed ? " lg:justify-center lg:px-0" : "";
  const labelClass = collapsed ? "lg:sr-only" : undefined;
  const heading = tab === "study"
    ? view === "today" ? "Today's learning" : studyViews.find((item) => item.id === view)?.label
    : studyTabs.find((item) => item.id === tab)?.label;

  return (
    <StudyLayoutContext.Provider value={{ view, setView, editRequest }}>
      <div data-student-workspace className={cn("grid min-w-0 items-start gap-3 [overflow-anchor:none] lg:h-[calc(100dvh-6rem)] lg:min-h-0 lg:gap-6 lg:overflow-hidden", collapsed
        ? "lg:grid-cols-[3.75rem_minmax(0,1fr)]"
        : "lg:grid-cols-[13rem_minmax(0,1fr)]")}>
        <aside className="min-w-0 rounded-xl border bg-card p-2 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:[scrollbar-width:none] lg:[&::-webkit-scrollbar]:hidden [overflow-anchor:none]">
          <div className={cn("flex items-center justify-between gap-2 px-1.5", collapsed && "lg:justify-center lg:px-0")}>
            <span className={cn("text-sm font-semibold", labelClass)}>Grade {grade} English</span>
            <Button type="button" variant="ghost" size="icon" className="size-10 lg:hidden" aria-label="Toggle learning menu" aria-expanded={mobileOpen} aria-controls={menuId} onClick={() => setMobileOpen(!mobileOpen)}>
              <Menu aria-hidden="true" className="size-5" />
            </Button>
            <Button type="button" variant="ghost" size="icon" className="hidden size-8 shrink-0 lg:inline-flex" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
              {collapsed ? <ChevronRight aria-hidden="true" className="size-4" /> : <ChevronLeft aria-hidden="true" className="size-4" />}
            </Button>
          </div>
          <div id={menuId} className={cn("mt-1 space-y-2 lg:block", mobileOpen ? "block" : "hidden")}>
            <nav aria-label="Choose grade" className={cn("grid grid-cols-3 gap-1 rounded-lg bg-muted/50 p-0.5", collapsed && "lg:grid-cols-1")}>
              <Link to="/" aria-label="Grade 10" aria-current={grade === 10 ? "page" : undefined} className={gradeClass(10)}>10</Link>
              <Link to="/grade-11" aria-label="Grade 11" aria-current={grade === 11 ? "page" : undefined} className={gradeClass(11)}>11</Link>
              <Link to="/grade-12" search={{}} aria-label="Grade 12" aria-current={grade === 12 ? "page" : undefined} className={gradeClass(12)}>12</Link>
            </nav>
            <nav aria-label="Learning areas" className="hidden space-y-0.5 lg:block">
              {studyTabs.map(({ id, label, Icon }) => (
                <button key={id} type="button" aria-label={label} title={collapsed ? label : undefined} aria-current={tab === id ? "page" : undefined} onClick={() => choose(id)}
                  className={cn(navItem, iconAlignment, "font-semibold", tab === id ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>
                  <Icon aria-hidden="true" className="size-4 shrink-0" />
                  <span className={labelClass}>{label}</span>
                </button>
              ))}
            </nav>
            <>
                {/* Keep the desktop study navigation in the same position on every learning page. */}
                <nav aria-label="Study views" className={cn("grid grid-cols-2 gap-0.5 border-t pt-2 sm:grid-cols-3 lg:grid-cols-1", tab !== "study" && "hidden lg:grid")}>
                  <p className={cn("col-span-full px-2 pb-0.5 text-xs font-medium text-muted-foreground", labelClass)}>Study plan</p>
                  {studyViews.filter(({ id }) => grade === 12 || id !== "roadmap").map(({ id, label, Icon }) => (
                    <button key={id} type="button" aria-label={label} title={collapsed ? label : undefined} aria-current={tab === "study" && view === id ? "page" : undefined}
                      onClick={() => { setView(id); if (tab !== "study") onChange("study"); setMobileOpen(false); }}
                      className={cn(navItem, iconAlignment, "font-medium", tab === "study" && view === id ? "bg-primary/10 text-primary" : "hover:bg-muted")}>
                      <Icon aria-hidden="true" className="size-4 shrink-0" />
                      <span className={labelClass}>{label}</span>
                    </button>
                  ))}
                </nav>
                <button type="button" aria-label="Edit learning profile" title={collapsed ? "Edit learning profile" : undefined} onClick={() => { if (tab === "study") setEditRequest((count) => count + 1); else { setPendingProfileEdit(true); onChange("study"); } setMobileOpen(false); }}
                  className={cn(navItem, iconAlignment, "border font-medium hover:bg-muted", tab !== "study" && "hidden lg:flex")}>
                  <UserRound aria-hidden="true" className="size-4 shrink-0" />
                  <span className={labelClass}>Edit learning profile</span>
                </button>
              </>
          </div>
        </aside>
        <div ref={contentPane} className="min-w-0 space-y-3 [overflow-anchor:none] lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overflow-x-hidden lg:overscroll-contain lg:[scrollbar-width:none] lg:[&::-webkit-scrollbar]:hidden">
          <div className="lg:hidden"><StudyNavigation tab={tab} onChange={choose} /></div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{heading}</h1>
          {children}
        </div>
      </div>
    </StudyLayoutContext.Provider>
  );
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
  const seenEdit=useRef(0);
  useEffect(()=>{if(seenEdit.current!==editRequest){seenEdit.current=editRequest;if(editRequest>0){manualEdit.current=true;setEditing(true);}}},[editRequest]);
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
