import { LowerGradeStudy } from "@/components/LowerGradeStudy";
import { Grade12Learning } from "@/components/Grade12Learning";
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import tutorLogo from "@/assets/tutor-logo.png";
import { AccountButton, AdminLink } from "@/components/SiteHeader";
import { SayaOwlHome, SayaOwlPaper } from "@/components/SayaOwlHome";
import { EXAM_UPLOAD_ACCEPT, emitExamUpload } from "@/lib/examUpload";
import { signInWithGoogle } from "@/components/RequireSignIn";
import { toast } from "sonner";
import { BookOpen, Calendar, CalendarDays, CalendarRange, ChartNoAxesColumn, ClipboardCheck, Map, Menu, PenLine, RotateCcw, UserRound, Home, Sparkles, FileUp, Users, HelpCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from "@/components/ui/tooltip";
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
export type Grade12StudyView = "weekly" | "monthly" | "revision";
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

/** Fixed-size slot prevents navigation movement when the wheel opens. */
function RadialGradePicker({grade,onSelect}:{grade:10|11|12;onSelect:(grade:10|11|12)=>void}) {
  const [open,setOpen]=useState(false);
  const [hoverBlocked,setHoverBlocked]=useState(false);
  const root=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const menu=useRef<HTMLDivElement>(null);
  const menuId=useId();
  useEffect(()=>{
    if(!open)return;
    const dismiss=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false);};
    document.addEventListener("pointerdown",dismiss);
    return ()=>document.removeEventListener("pointerdown",dismiss);
  },[open]);
  const select=(n:10|11|12)=>{setOpen(false);setHoverBlocked(true);trigger.current?.focus({preventScroll:true});if(n!==grade)onSelect(n);};
  return <div ref={root} className="relative grid size-[64px] shrink-0 place-items-center md:size-[72px]"
    onPointerEnter={e=>{if(e.pointerType==="mouse"&&!hoverBlocked)setOpen(true);}}
    onPointerLeave={e=>{if(e.pointerType==="mouse"){setOpen(false);setHoverBlocked(false);}}}
    onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setOpen(false);}}
    onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();setOpen(false);setHoverBlocked(true);trigger.current?.focus();}}}>
    <button ref={trigger} type="button" aria-label={`Grade ${grade} English, choose grade`} aria-expanded={open} aria-controls={menuId}
      className={cn("grid size-11 place-items-center rounded-full bg-primary text-base font-bold text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",open&&"pointer-events-none opacity-0")}
      onClick={()=>{setHoverBlocked(false);setOpen(v=>!v);}}
      onKeyDown={e=>{if(e.key==="Enter"||e.key===" "||e.key==="ArrowDown"){e.preventDefault();setOpen(true);requestAnimationFrame(()=>menu.current?.querySelector("button")?.focus());}}}>{grade}</button>
    <div ref={menu} id={menuId} role="group" aria-label="Choose grade" inert={!open} className={cn("absolute inset-0 grid place-items-center transition-[opacity,transform] duration-150 motion-reduce:transition-none",open?"scale-100 opacity-100":"pointer-events-none scale-[0.61] opacity-0")}>
      <svg viewBox="0 0 78 78" aria-hidden="true" className="pointer-events-none absolute size-full">
        {([10,11,12] as const).map((n,i)=>{
          const a=(-90+i*120)*Math.PI/180,b=a+2*Math.PI/3;
          return <path key={n} d={`M39 39 L${39+38*Math.cos(a)} ${39+38*Math.sin(a)} A38 38 0 0 1 ${39+38*Math.cos(b)} ${39+38*Math.sin(b)} Z`} className={n===grade?"fill-primary":"fill-primary/15"} stroke="var(--color-background)" strokeWidth="1.5"/>;
        })}
      </svg>
      {([10,11,12] as const).map((n,i)=><button key={n} type="button" aria-label={`Grade ${n} English`} aria-pressed={grade===n} tabIndex={open?0:-1}
        className={cn("absolute inset-0 grid place-items-center rounded-full text-xs font-bold hover:bg-primary/20 focus-visible:bg-primary/25 focus-visible:outline-none",grade===n?"text-primary-foreground":"text-primary")}
        style={{clipPath:["polygon(50% 50%,50% 0,100% 0,100% 79%)","polygon(50% 50%,100% 79%,100% 100%,0 100%,0 79%)","polygon(50% 50%,0 79%,0 0,50% 0)"][i]}}
        onClick={()=>select(n)}><span className="absolute" style={{left:`${50+27*Math.cos((-30+i*120)*Math.PI/180)}%`,top:`${50+27*Math.sin((-30+i*120)*Math.PI/180)}%`,transform:"translate(-50%,-50%)"}}>{n}</span></button>)}
    </div>
  </div>;
}

export function StudentLearningLayout({ grade, tab, onChange, studyFrom, children, tutor = false, detail = false, pageTitle, popup = true, studyView }: {
  grade: 10 | 11 | 12;
  tab: StudyTab;
  onChange: (tab: StudyTab, studyFrom?: "today" | "roadmap") => void;
  studyFrom?: "today" | "roadmap";
  studyView?: Grade12StudyView;
  children: ReactNode;
  tutor?: boolean;
  detail?: boolean;
  pageTitle?: string;
  popup?: boolean;
}) {
  const [view, setView] = useState<StudyView>(studyView ?? (studyFrom === "roadmap" ? "roadmap" : "today"));
  const navigate = useNavigate();
  const pathname=useRouterState({select:s=>s.location.pathname});
  useEffect(()=>{try{sessionStorage.setItem("academy-workspace-grade",String(grade));}catch{}},[grade]);
  const { session } = useAuth();
  const uploadRef = useRef<HTMLInputElement>(null);
  const upload = () => { if (session) uploadRef.current?.click(); else toast("Sign in to upload an exam paper", { action: { label: "Sign in", onClick: () => void signInWithGoogle() } }); };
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
    if (pane && window.matchMedia("(min-width: 768px)").matches) pane.scrollTop = 0;
  }, [tab, view]);

  useEffect(() => {
    if (grade === 12 || studyFrom) setView(studyView ?? (studyFrom === "roadmap" ? "roadmap" : "today"));
  }, [studyFrom, grade, studyView]);

  const choose = (next: StudyTab) => {
    if (next !== "study") setEditRequest(0);
    else setView("today");
    if (detail || tutor || next !== tab || (next === "study" && (studyFrom === "roadmap" || studyView))) onChange(next,next==="study"?"today":undefined);
    setMobileOpen(false);
  };
  const chooseView = (next: StudyView) => {
    setView(next); if (detail || tutor || tab !== "study" || next==="roadmap") onChange("study",next==="roadmap"?"roadmap":"today"); setMobileOpen(false);
  };
  const changeGrade = (next: string) => {
    if(tutor){void navigate({to:"/tutor",search:prev=>({...prev,grade:Number(next) as 10|11|12})});return;}
    if (next === "10") void navigate({to:"/"});
    else if (next === "11") void navigate({to:"/grade-11"});
    else if (next === "12") void navigate({to:"/grade-12",search:{}});
  };
  const heading = pageTitle ?? (tab === "study" ? view === "today" ? "Today's learning" : studyViews.find(item => item.id === view)?.label : studyTabs.find(item => item.id === tab)?.label);
  const labelClass = "md:sr-only xl:not-sr-only";
  const navItem = cn("flex h-10 min-h-10 w-full shrink-0 items-center gap-2.5 rounded-lg px-3 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary md:justify-center md:px-0", "xl:justify-start xl:px-3");
  const navGroup = "flex shrink-0 flex-col gap-1 border-t border-border/50 pt-3 mt-3 md:mt-0 [@media(min-height:850px)]:md:gap-1.5";
  // Explicit heading spacing must not depend on the active row background or sr-only resets.
  const navHeading = "mb-2 px-3 pt-1 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground md:hidden xl:block";
  const active = "bg-primary text-primary-foreground";
  const inactive = "hover:bg-primary/5 text-foreground";
  const gradePicker = () => <RadialGradePicker grade={grade} onSelect={n=>changeGrade(String(n))}/>;
  const primary = studyTabs.map(({id,label,Icon})=>({id,label:id==="study"?"Today":label,Icon:id==="study"?Home:Icon}));
  // Keep the existing study views and stored records for future integration; only simplify navigation.
  const secondary = studyViews.filter(item=>item.id==="roadmap");
  const showProfile = () => { if(tutor||detail){try{sessionStorage.setItem("academy-edit-profile",String(grade));}catch{}onChange("study","today");setMobileOpen(false);return;} if(tab==="study") setEditRequest(count=>count+1); else {setPendingProfileEdit(true);onChange("study");} setMobileOpen(false); };
  return <StudyLayoutContext.Provider value={{view,setView,editRequest}}>
    <div data-student-workspace className={cn("grid min-w-0 bg-background [overflow-anchor:none] md:h-dvh md:grid-cols-[5.5rem_minmax(0,1fr)] md:overflow-hidden xl:grid-cols-[15rem_minmax(0,1fr)]",tutor&&"h-dvh grid-rows-[auto_minmax(0,1fr)] md:grid-rows-1")}>
      <input ref={uploadRef} type="file" accept={EXAM_UPLOAD_ACCEPT} className="sr-only" tabIndex={-1} onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)emitExamUpload(file);}}/>
      <SayaOwlPaper key={grade} grade={grade}/>
      {!tutor&&popup&&<SayaOwlHome grade={grade} lessonContext={`Grade ${grade} English — student learning workspace`}/>}
      <header className="flex items-center gap-2 border-b border-border/50 px-3 py-2 md:hidden">
        <Button variant="ghost" size="icon" aria-label="Toggle learning menu" aria-expanded={mobileOpen} aria-controls={menuId} onClick={()=>setMobileOpen(v=>!v)}><Menu/></Button>
        <img src={tutorLogo} alt="" className="size-8"/><span className="min-w-0 flex-1 truncate text-sm font-bold">Sayar Owl Academy</span>{gradePicker()}<AdminLink/><AccountButton/>
      </header>
      <TooltipProvider delayDuration={150} skipDelayDuration={100}><aside id={menuId} className={cn("min-w-0 bg-muted/35 px-3 py-3 md:flex md:h-full md:min-h-0 md:flex-col md:overflow-y-auto md:border-r md:border-border/50 md:px-2 md:[scrollbar-width:none] md:[&::-webkit-scrollbar]:hidden","xl:px-4",mobileOpen?"block max-md:absolute max-md:inset-x-0 max-md:top-14 max-md:z-50 max-md:max-h-[75dvh] max-md:overflow-y-auto max-md:bg-background":"hidden")}>
        <div className={cn("hidden shrink-0 items-center gap-2 py-2 md:flex md:justify-center","xl:justify-start")}>
          <img src={tutorLogo} alt="" className="size-9 shrink-0"/>
          <span className={cn("text-sm font-bold leading-tight",labelClass)}>Sayar Owl<br/>Academy</span>
        </div>
        <div className="mb-2 hidden shrink-0 justify-center py-2 md:flex">{gradePicker()}</div>
        <div className="min-w-0 md:flex md:grow md:shrink-0 md:flex-col md:justify-evenly md:gap-3 md:py-1">
        <nav aria-label="Learning" className={navGroup}>
          <p className={navHeading}>Learning</p>
          {primary.map(({id,label,Icon})=><Tooltip key={id}><TooltipTrigger asChild><button key={id} type="button" aria-label={label} aria-current={!tutor&&!pageTitle&&tab===id&&(id!=="study"||view==="today")?"page":undefined} onClick={()=>choose(id)} className={cn(navItem,!tutor&&!pageTitle&&tab===id&&(id!=="study"||view==="today")?active:inactive)}><Icon className="size-5 shrink-0" aria-hidden="true"/><span className={labelClass}>{label}</span></button></TooltipTrigger><TooltipContent side="right" sideOffset={10} className="z-[80] hidden md:block xl:hidden">{label}</TooltipContent></Tooltip>)}
        </nav>
        <nav aria-label="AI tools" className={navGroup}>
          <p className={navHeading}>AI tools</p>
          <Tooltip><TooltipTrigger asChild><Link to="/tutor" search={{grade}} aria-label="AI Tutor" aria-current={tutor?"page":undefined} className={cn(navItem,tutor?active:inactive)}><Sparkles className="size-5 shrink-0"/><span className={labelClass}>AI Tutor</span></Link></TooltipTrigger><TooltipContent side="right" sideOffset={10} className="z-[80] hidden md:block xl:hidden">AI Tutor</TooltipContent></Tooltip>
          <Tooltip><TooltipTrigger asChild><button type="button" aria-label="Upload exam paper" onClick={upload} className={cn(navItem,inactive)}><FileUp className="size-5 shrink-0"/><span className={labelClass}>Upload exam paper</span></button></TooltipTrigger><TooltipContent side="right" sideOffset={10} className="z-[80] hidden md:block xl:hidden">Upload exam paper</TooltipContent></Tooltip>
        </nav>
        <nav aria-label="My study" className={navGroup}>
          <p className={navHeading}>My study</p>
          {secondary.map(({id,label,Icon})=><Tooltip key={id}><TooltipTrigger asChild><button key={id} type="button" aria-label={label} aria-current={!tutor&&!detail&&tab==="study"&&view===id?"page":undefined} onClick={()=>chooseView(id)} className={cn(navItem,!tutor&&!detail&&!pageTitle&&tab==="study"&&view===id?active:inactive)}><Icon className="size-5 shrink-0" aria-hidden="true"/><span className={labelClass}>{label}</span></button></TooltipTrigger><TooltipContent side="right" sideOffset={10} className="z-[80] hidden md:block xl:hidden">{label}</TooltipContent></Tooltip>)}
          {grade === 12 && studyViews.filter((item): item is Extract<(typeof studyViews)[number], {id: Grade12StudyView}> => item.id === "weekly" || item.id === "monthly" || item.id === "revision").map(({id,label,Icon}) => (
            <Tooltip key={id}><TooltipTrigger asChild>
              <Link to="/grade-12" search={{area:"study",studyView:id}} aria-label={label}
                aria-current={studyView===id?"page":undefined} className={cn(navItem,studyView===id?active:inactive)}
                onClick={()=>setMobileOpen(false)}>
                <Icon className="size-5 shrink-0" aria-hidden="true"/>
                <span className={labelClass}>{label}</span>
              </Link>
            </TooltipTrigger><TooltipContent side="right" sideOffset={10} className="z-[80] hidden md:block xl:hidden">{label}</TooltipContent></Tooltip>
          ))}
          <Tooltip><TooltipTrigger asChild><Link to="/progress" search={{grade}} aria-label="My Progress" aria-current={pathname==="/progress"?"page":undefined} className={cn(navItem,pathname==="/progress"?active:inactive)}><ChartNoAxesColumn className="size-5 shrink-0"/><span className={labelClass}>My Progress</span></Link></TooltipTrigger><TooltipContent side="right" sideOffset={10} className="z-[80] hidden md:block xl:hidden">My Progress</TooltipContent></Tooltip>
        </nav>
        <nav aria-label="Academy" className={navGroup}>
          <p className={navHeading}>Academy</p>
          <Tooltip><TooltipTrigger asChild><Link to="/classrooms" search={{grade}} aria-label="Classrooms" aria-current={pathname==="/classrooms"?"page":undefined} className={cn(navItem,pathname==="/classrooms"?active:inactive)}><Users className="size-5 shrink-0"/><span className={labelClass}>Classrooms</span></Link></TooltipTrigger><TooltipContent side="right" sideOffset={10} className="z-[80] hidden md:block xl:hidden">Classrooms</TooltipContent></Tooltip>
          <Tooltip><TooltipTrigger asChild><Link to="/guide" search={{grade}} aria-label="Guide" aria-current={pathname==="/guide"?"page":undefined} className={cn(navItem,pathname==="/guide"?active:inactive)}><HelpCircle className="size-5 shrink-0"/><span className={labelClass}>Guide</span></Link></TooltipTrigger><TooltipContent side="right" sideOffset={10} className="z-[80] hidden md:block xl:hidden">Guide</TooltipContent></Tooltip>
        </nav>
        </div>
        <div className="mt-3 shrink-0 border-t border-border/50 pt-3 md:mt-2 md:pb-1"><Tooltip><TooltipTrigger asChild><button type="button" aria-label="Edit learning profile" onClick={showProfile} className={cn(navItem,inactive)}><UserRound className="size-5 shrink-0"/><span className={labelClass}>Learning profile</span></button></TooltipTrigger><TooltipContent side="right" sideOffset={10} className="z-[80] hidden md:block xl:hidden">Learning profile</TooltipContent></Tooltip></div>
      </aside></TooltipProvider>
      <div ref={contentPane} className={cn("min-w-0 px-4 pb-24 pt-3 [overflow-anchor:none] md:h-full md:min-h-0 md:overflow-y-auto md:overflow-x-hidden md:overscroll-contain md:px-6 md:pb-8 md:[scrollbar-width:none] md:[&::-webkit-scrollbar]:hidden xl:px-10",tutor&&"flex min-h-0 flex-col overflow-hidden !p-0")}>
        {tutor ? children : <div className="mx-auto max-w-6xl space-y-5">
          <div className="flex items-center justify-between gap-3">
            
            <span className="hidden text-xs text-muted-foreground xl:block">Workspace / {heading}</span>
            <div className="ml-auto hidden items-center gap-2 md:flex"><AdminLink/><AccountButton/></div>
          </div>
          {!detail&&<h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{heading}</h1>}
          {!detail&&tab==="study"&&(view==="weekly"||view==="monthly")&&<nav aria-label="Study period" className="flex gap-1 rounded-lg bg-muted/50 p-1 w-fit">{(["weekly","monthly"] as const).map(v=>grade===12?<Link key={v} to="/grade-12" search={{area:"study",studyView:v}} aria-current={view===v?"page":undefined} className={cn("rounded-md px-4 py-2 text-sm font-medium capitalize",view===v?"bg-card text-primary shadow-sm":"text-muted-foreground")}>{v}</Link>:<button key={v} type="button" aria-pressed={view===v} onClick={()=>setView(v)} className={cn("rounded-md px-4 py-2 text-sm font-medium capitalize",view===v?"bg-card text-primary shadow-sm":"text-muted-foreground")}>{v}</button>)}</nav>}
          {children}
        </div>}
      </div>
      <nav aria-label="Learning navigation" className={cn("fixed inset-x-0 bottom-0 z-50 grid grid-cols-4 border-t border-border/60 bg-background pb-[env(safe-area-inset-bottom)] md:hidden",tutor&&"hidden")}>{primary.map(({id,label,Icon})=><button key={id} type="button" aria-current={tab===id?"page":undefined} onClick={()=>choose(id)} className={cn("flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium",tab===id?"text-primary":"text-muted-foreground")}><Icon className="size-5"/>{label}</button>)}</nav>
    </div>
  </StudyLayoutContext.Provider>;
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
  useEffect(()=>{try{if(sessionStorage.getItem("academy-edit-profile")===String(grade)){sessionStorage.removeItem("academy-edit-profile");manualEdit.current=true;setEditing(true);}}catch{}},[grade]);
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
      {!layout&&<div className="grid grid-cols-3 gap-1 rounded-xl border bg-card p-1 sm:grid-cols-6">{(["today","roadmap"] as const).map(t=><button key={t} type="button" aria-pressed={tab===t} onClick={()=>setTab(t)} className={tile+" capitalize "+(tab===t?"bg-primary text-primary-foreground":"hover:bg-muted")}>{t}</button>)}</div>}
      {tab==="revision"?<section className="space-y-3">{revision??<p>Use Practice to review previously learned exercises.</p>}</section>:grade===12?<Grade12Learning uid={uid} profile={profile} view={tab} studyTask={studyTask}/>:<LowerGradeStudy key={grade} uid={uid} grade={grade} profile={profile} view={tab} onLearn={onLearn} onPractice={onPractice} onExam={onExam}/>}
    </>}
    <p className="text-xs text-muted-foreground">Your learning profile is saved locally and synchronized with your account when connected.</p>
  </section>;
}
