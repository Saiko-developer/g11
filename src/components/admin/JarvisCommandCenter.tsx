import { JarvisMissionControl, type MissionScope } from "./JarvisMissionControl";
import { useEffect, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { jarvisSnapshot, jarvisInspectUnit, jarvisAsk, jarvisDiagnose } from "@/lib/jarvis.functions";
import { Activity, ArrowLeft, AudioLines, BookOpen, Bot, Calendar, ClipboardList, Database, LayoutDashboard, ListTodo, Radio, Send, Settings, ShieldCheck, Sparkles, Wrench, Zap } from "lucide-react";

const panel = "rounded-xl border border-cyan-400/20 bg-[#071b2c] p-4 shadow-[0_0_20px_rgba(6,182,212,0.05)]";
const link = "flex items-center gap-2 rounded-lg border border-cyan-400/20 bg-cyan-400/5 px-3 py-2.5 text-sm text-cyan-100 hover:bg-cyan-400/15 focus-visible:outline-2 focus-visible:outline-cyan-300";
export const academyNavigation = [
  {name:"Academy Overview",id:"overview",icon:LayoutDashboard}, {name:"Teacher Setup",id:"teaching",icon:BookOpen}, {name:"Audio Manager",id:"audio",icon:AudioLines}, {name:"Past Paper Manager",id:"pastPapers",icon:ClipboardList}, {name:"Students & Teachers",id:"students",icon:ShieldCheck}, {name:"Payments",id:"payments",icon:Database}, {name:"Teacher Requests",id:"requests",icon:ListTodo}, {name:"Support Inbox",id:"support",icon:Send}, {name:"Announcements",id:"announcements",icon:Radio}, {name:"AI services",id:"ai",icon:Settings},
] as const;
export type AcademyWorkspaceId = typeof academyNavigation[number]["id"];
const navigation = [
  { name: "Command Center", icon: LayoutDashboard }, { name: "AI Employee", icon: Bot },
  { name: "Tasks", icon: ListTodo }, { name: "Agents", icon: Sparkles },
  { name: "Workflows", icon: Zap }, { name: "Calendar", icon: Calendar },
  { name: "Memory", icon: Database }, { name: "Knowledge Base", icon: BookOpen },
  { name: "Tools & Skills", icon: Wrench }, { name: "Reports", icon: ClipboardList },
  { name: "Settings", icon: Settings },
] as const;

function Panel({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
  return <section className={panel + " " + className}><h2 className="mb-4 flex items-center gap-2 border-b border-cyan-400/15 pb-3 text-xs font-semibold uppercase tracking-[0.14em] text-cyan-200"><span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />{title}</h2>{children}</section>;
}

function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-slate-700 p-4 text-sm leading-relaxed text-slate-400">{children}</div>;
}

function Core({ status }: { status: string }) {
  return <div className="relative isolate grid min-h-[250px] place-items-center overflow-hidden rounded-xl border border-cyan-400/25 bg-[#041321]">
    <div aria-hidden="true" className="absolute inset-0 opacity-30" style={{ backgroundImage: "radial-gradient(circle, #22d3ee 0.7px, transparent 0.8px)", backgroundSize: "22px 22px", maskImage: "radial-gradient(ellipse, black, transparent 75%)" }} />
    <svg aria-hidden="true" viewBox="0 0 520 260" className="absolute h-full w-full max-w-[650px] text-cyan-400">
      <defs><radialGradient id="jarvis-glow"><stop stopColor="#0891b2" stopOpacity=".32"/><stop offset="1" stopColor="#0891b2" stopOpacity="0"/></radialGradient></defs>
      <circle cx="260" cy="130" r="125" fill="url(#jarvis-glow)"/>
      {[76, 84, 94, 105].map(r => <circle key={r} cx="260" cy="130" r={r} fill="none" stroke="currentColor" opacity={r === 84 ? .75 : .2} strokeDasharray={r === 105 ? "2 7" : undefined}/>)}
      {[25, 55, 80].map(r => <ellipse key={r} cx="260" cy="130" rx={r} ry="84" fill="none" stroke="currentColor" opacity=".23"/>)}
      {[-60,-30,0,30,60].map(y => <ellipse key={y} cx="260" cy={130+y} rx={Math.sqrt(84*84-y*y)} ry="13" fill="none" stroke="currentColor" opacity=".25"/>)}
      <g className="origin-center motion-safe:animate-[spin_28s_linear_infinite]" style={{ transformBox: "view-box" }}><ellipse cx="260" cy="130" rx="155" ry="39" transform="rotate(-25 260 130)" fill="none" stroke="currentColor" opacity=".5"/><circle cx="400" cy="65" r="3" fill="#a5f3fc"/></g>
      <ellipse cx="260" cy="225" rx="120" ry="12" fill="none" stroke="currentColor" opacity=".35"/>
    </svg>
    <div className="relative text-center"><div className="text-4xl font-semibold tracking-[.22em] text-cyan-200 sm:text-5xl" style={{textShadow:"0 0 24px #0891b2"}}>JARVIS</div><p className="mt-3 text-xs tracking-[.25em] text-cyan-300">ADMIN AI EMPLOYEE</p><p className="mt-6 text-xs text-slate-300">{status}</p></div>
  </div>;
}

export function JarvisCommandCenter({renderAcademy,initialAcademySection,onSignOut}:{renderAcademy?:(id:AcademyWorkspaceId)=>ReactNode;initialAcademySection?:AcademyWorkspaceId;onSignOut?:()=>void}) {
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.getAttribute("data-jarvis-workspace");
    root.setAttribute("data-jarvis-workspace", "");
    return () => {
      if(previous === null) root.removeAttribute("data-jarvis-workspace");
      else root.setAttribute("data-jarvis-workspace", previous);
    };
  }, []);
  const [section, setSection] = useState<string>(()=>academyNavigation.find(item=>item.id===initialAcademySection)?.name??"Command Center");
  const academySection=renderAcademy?academyNavigation.find(item=>item.name===section):undefined;
  const [lastAcademy,setLastAcademy]=useState<AcademyWorkspaceId|null>(initialAcademySection??null);
  const [assistantOpen,setAssistantOpen]=useState(false);
  useEffect(()=>{if(academySection)setLastAcademy(academySection.id);},[academySection]);
  const [now, setNow] = useState<Date | null>(null);
  const [command, setCommand] = useState("");
  const [missionProposal,setMissionProposal]=useState<MissionScope|null>(null);
  const [missionContext,setMissionContext]=useState<MissionScope|null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<{role:"user"|"assistant";content:string}[]>([]);
  const [lastRun, setLastRun] = useState<Awaited<ReturnType<typeof jarvisAsk>> | null>(null);
  const [grade, setGrade] = useState<10|11|12>(12);
  const [unit, setUnit] = useState(1);
  const [inspection, setInspection] = useState<Awaited<ReturnType<typeof jarvisInspectUnit>>|null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [inspectionError,setInspectionError] = useState("");
  const [diagnostics,setDiagnostics] = useState<Record<string,Awaited<ReturnType<typeof jarvisDiagnose>>>>({});
  const [diagnosticBusy,setDiagnosticBusy] = useState<string|null>(null);
  const [diagnosticError,setDiagnosticError] = useState("");
  const diagnoseFn = useServerFn(jarvisDiagnose);
  const runDiagnostic = async (provider:"OpenRouter"|"Kilo",mode:"text"|"tool") => {
    if(diagnosticBusy||busy)return;
    const key=provider+":"+mode;
    setDiagnosticBusy(key);setDiagnosticError("");
    try {const result=await diagnoseFn({data:{provider,mode}});setDiagnostics(old=>({...old,[key]:result}));}
    catch {setDiagnosticError("Diagnostic server request failed or hosting deadline exceeded. No provider result was returned.");}
    finally {setDiagnosticBusy(null);}
  };
  const snapshotFn = useServerFn(jarvisSnapshot);
  const inspectFn = useServerFn(jarvisInspectUnit);
  const askFn = useServerFn(jarvisAsk);
  const query = useQuery({queryKey:["jarvis-snapshot"],queryFn:()=>snapshotFn(),staleTime:30000,retry:false,refetchOnWindowFocus:false});
  const snapshot = query.data;
  const audio = snapshot?.audio;
  const state = diagnosticBusy ? "Testing AI provider" : busy ? "Analyzing with AI" : inspecting || query.isFetching ? "Inspecting project" : snapshot?.providerConfigured ? "Ready · Controlled tasks" : "Free AI provider not configured";
  const grade12 = audio?.grades.find(g=>g.grade===12);
  useEffect(() => { setNow(new Date()); const timer = window.setInterval(() => setNow(new Date()), 1000); return () => window.clearInterval(timer); }, []);
  const select = (name: string) => { setSection(name); setNotice(""); };
  const prepare = (value: string) => { setCommand(value); setSection("AI Employee"); setNotice(""); };
  const tools = [
    { title: "Teaching Setup", href: "/admin?panel=teaching", icon: BookOpen },
    { title: "Audio Manager", href: "/admin?panel=audio", icon: AudioLines },
    { title: "AI services", href: "/admin", icon: Settings },
  ];
  const quick = ["Check unfinished Grade 12 work", "Plan missing whiteboards", "Plan missing audio", "Review failed jobs", "Prepare a project report"];
  const inspect = async () => {
    if(inspecting) return;
    setInspecting(true);setInspection(null);setInspectionError("");
    try {setInspection(await inspectFn({data:{grade,unit}}));}
    catch {setInspectionError("Unit inspection failed. Try again.");}
    finally {setInspecting(false);}
  };
  const ask = async () => {
    if(busy||diagnosticBusy||!command.trim())return;
    const input=command.trim();
    // Only explicit, fully scoped creation requests become proposals. No AI tool
    // response can directly execute a write or bypass the confirmation screen.
    const normalized=input.replace(/^(?:hey\s+)?(?:jarvis[,:]?\s+)?(?:please\s+)?/i,"").trim().replace(/[.!]+$/,"");
    const scoped=/^(?:generate|prepare|create)\s+(?:(?:only|the first|first)\s+)?(?:(all|\d+)\s+)?(?:the\s+)?missing\s+whiteboards?\s+(?:for\s+)?grade\s*12\s+unit\s*(1[0-2]|[1-9])\s+(reading|vocabulary|grammar|listening|speaking|writing)(?:\s+first)?$/i.exec(normalized);
    const follow=/^(?:generate|prepare|create)\s+(?:(?:only|the first|first)\s+)?(\d+)\s+(?:missing\s+)?(?:clips?|whiteboards?)(?:\s+first)?(?:,?\s+then\s+stop)?$/i.exec(normalized);
    const resume=/^(?:ok[,\s]+)?(?:continue|resume|generate)\s+(?:all\s+)?(?:the\s+)?(?:remaining|missing)\s+(?:clips?|whiteboards?)$/i.test(normalized);
    const context=missionContext??missionProposal;
    const quantity=scoped&&scoped[1]&&scoped[1].toLowerCase()!=="all"?Number(scoped[1]):follow?Number(follow[1]):undefined;
    if(quantity!==undefined&&(!Number.isInteger(quantity)||quantity<1||quantity>30)){
      setNotice("Choose a clip limit from 1 to 30, or request all remaining clips.");return;
    }
    if(scoped||follow||resume){
      if(!scoped&&!context){setNotice("Specify Grade 12, unit and section first, or select an existing mission in Tasks.");return;}
      const proposal:MissionScope=scoped?{unit:Number(scoped[2]),skill:scoped[3].toLowerCase() as MissionScope["skill"],limit:quantity}:{unit:context!.unit,skill:context!.skill,limit:resume?undefined:quantity};
      setMissionProposal(proposal);setMissionContext(proposal);
      setHistory(h=>[...h,{role:"user" as const,content:input},{role:"assistant" as const,content:"Proposed: Grade 12 Unit "+proposal.unit+" "+proposal.skill+" — "+(proposal.limit?"up to "+proposal.limit+" clips, then stop":"all remaining clips")+". Confirm the mission and run limit in Tasks. Existing drafts and approvals will be preserved."}].slice(-8));
      setCommand("");setNotice("");setLastRun(null);setSection("Tasks");return;
    }
    const contextualInput=academySection ? ("Current admin workspace: "+academySection.name+". Exact grade/unit selection inside this page is not available to JARVIS. "+input).slice(0,3000):input;setBusy(true);setNotice("");setLastRun(null);
    try {
      const result=await askFn({data:{command:contextualInput,history:history.slice(-8).map(m=>({...m,content:m.content.slice(0,4000)}))}});
      setLastRun(result);
      if(result.ok){setHistory(h=>[...h,{role:"user" as const,content:input},{role:"assistant" as const,content:result.text}].slice(-8));setCommand("");}
      else setNotice(result.text);
    }catch{setNotice("JARVIS could not finish this request. Check AI provider configuration, quota or connection and try again.");}
    finally{setBusy(false);}
  };
  const composer = <div className="space-y-3"><div className="max-h-[480px] space-y-3 overflow-y-auto" aria-live="polite">{history.map((m,i)=><div key={i} className={"rounded-lg border p-3 text-sm whitespace-pre-wrap break-words "+(m.role==="user"?"ml-4 border-cyan-400/25 bg-cyan-400/10":"mr-4 border-slate-700 bg-[#041321]")}><p className="mb-1 text-xs text-cyan-300">{m.role==="user"?"Admin":"JARVIS"}</p>{m.content}</div>)}</div><form onSubmit={e=>{e.preventDefault();void ask();}} className="space-y-3"><label htmlFor="jarvis-command" className="text-xs uppercase tracking-wider text-cyan-200">Talk to JARVIS</label><textarea id="jarvis-command" maxLength={3000} disabled={busy} value={command} onChange={e=>setCommand(e.target.value)} placeholder="Hey JARVIS, check unfinished Grade 12 work…" rows={3} className="w-full resize-y rounded-lg border border-cyan-400/25 bg-[#041321] p-3 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-2 focus:outline-cyan-400"/><div className="flex flex-wrap gap-2"><button type="submit" disabled={busy||!!diagnosticBusy||!command.trim()} className={link+" disabled:opacity-40"}><Send className="size-4"/>{busy?"Analyzing…":"Ask JARVIS"}</button><button type="button" disabled={busy} onClick={()=>{setHistory([]);setLastRun(null);setNotice("");}} className={link}>Clear conversation</button></div>{notice&&<div role="alert" className="space-y-2 text-sm text-amber-200"><p>{notice}</p><button type="button" onClick={()=>select("Settings")} className={link}>Open provider diagnostics</button></div>}</form><p className="text-xs text-slate-400">Chat analysis is read-only. Explicit Grade 12 missing-whiteboard commands open a mission proposal for admin confirmation. Free-first chat · Conversation retained in this page only.</p>{lastRun&&<div className="space-y-1 rounded-lg border border-cyan-400/15 p-3 text-xs text-slate-400"><p>Provider: {lastRun.provider??"Unavailable"}</p><p>Model route: {lastRun.model??"Unavailable"}</p><p>Returned model: {lastRun.actualModel??"Unavailable"}</p><p>Execution mode: {lastRun.mode==="native"?"Native tool calling":lastRun.mode==="grounded"?"Server-grounded analysis":lastRun.mode==="chat"?"Text conversation":"Unavailable"}</p><p>Attempts: {lastRun.attempts.join(" → ")||"None"}</p><p>Data tools used: {lastRun.tools.join(", ")||"None"}</p><p>Tokens: input {lastRun.usage?.inputTokens??"Unavailable"} / output {lastRun.usage?.outputTokens??"Unavailable"}</p></div>}</div>;
  const inspector = <div className="space-y-3"><div className="flex flex-wrap items-end gap-2"><label className="text-xs text-slate-400">Grade<select disabled={inspecting} value={grade} onChange={e=>{setGrade(Number(e.target.value) as 10|11|12);setInspection(null);}} className="mt-1 block rounded border border-cyan-400/20 bg-[#041321] p-2 text-slate-200">{[10,11,12].map(g=><option key={g}>{g}</option>)}</select></label><label className="text-xs text-slate-400">Unit<select disabled={inspecting} value={unit} onChange={e=>{setUnit(Number(e.target.value));setInspection(null);}} className="mt-1 block rounded border border-cyan-400/20 bg-[#041321] p-2 text-slate-200">{Array.from({length:12},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label><button disabled={inspecting} onClick={()=>void inspect()} className={link+" disabled:opacity-40"}>{inspecting?"Inspecting…":"Inspect unit"}</button></div>{inspectionError&&<p role="alert" className="text-sm text-amber-200">{inspectionError}</p>}{inspection&&<div className="space-y-2"><p className="text-sm text-cyan-200">Grade {inspection.grade} · Unit {inspection.unit}</p>{inspection.sections.map(s=><div key={s.skill} className="rounded-lg border border-cyan-400/15 p-3 text-xs text-slate-300"><p className="mb-1 font-medium capitalize text-cyan-200">{s.skill}</p><p>Catalog clips: {s.audio?.catalogClips??"Unavailable"} · Approved MP3 metadata: {s.audio?.approvedAudio??"Unavailable"} · Not approved: {s.audio?.missingApprovedAudio??"Unavailable"}</p><p>Whiteboards: {s.board ? s.board.approved+" approved / "+s.board.draft+" draft / "+s.board.missing+" missing ("+s.board.clips+" known)" : "Unavailable / not supported"}</p></div>)}<p className="text-xs text-slate-400">{inspection.limitation}</p></div>}</div>;
  const discovered = audio?.grades.flatMap(g=>g.units.filter(u=>u.missingApprovedAudio>0||u.scriptDrafts>0||u.failedClips>0).map(u=>({grade:g.grade,...u})))??[];
  const metrics = [{label:"Catalog clips",value:audio?.catalogClips},{label:"Pending audio review",value:audio?.pendingAudio},{label:"Failed audio clips",value:audio?.failedClips},{label:"Approved audio",value:audio?.approvedAudio},{label:"Missing approved audio",value:audio?.missingApprovedAudio},{label:"Audio jobs in progress",value:audio?.inProgressClips}];
  return <div className="jarvis-workspace min-h-screen bg-[#03101e] text-slate-100 lg:grid lg:grid-cols-[220px_minmax(0,1fr)]">
    <aside className="border-b border-cyan-400/20 bg-[#061626] p-4 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:overflow-hidden lg:border-b-0 lg:border-r">
      <a href="/admin?panel=legacy" className="mb-5 flex items-center gap-2 text-xs text-slate-400 hover:text-cyan-200"><ArrowLeft className="size-4"/>Classic admin</a>
      <div className="mb-6 flex items-center gap-3"><span className="grid size-10 place-items-center rounded-full border border-cyan-400/60 bg-cyan-400/10 shadow-[0_0_18px_rgba(34,211,238,.22)]"><Bot className="size-5 text-cyan-300"/></span><div><strong className="tracking-[.22em] text-cyan-200">JARVIS</strong><p className="text-[10px] uppercase tracking-wider text-slate-400">Command Center</p></div></div>
      <nav aria-label="JARVIS navigation" className="flex min-h-0 gap-1 overflow-x-auto lg:flex-1 lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto lg:pr-1">{[...navigation,...(renderAcademy?academyNavigation:[])].map(item => <button key={item.name} type="button" aria-current={section === item.name ? "page" : undefined} onClick={() => select(item.name)} className={"flex shrink-0 items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-cyan-300 " + (section === item.name ? "border border-cyan-400/40 bg-cyan-400/10 text-cyan-100" : "text-slate-400 hover:bg-cyan-400/5 hover:text-cyan-100")}><item.icon className="size-4"/>{item.name}</button>)}</nav>
      {onSignOut&&<button className={link+" mt-3"} onClick={onSignOut}>Sign out</button>}
      <div className="mt-auto hidden shrink-0 pt-3 lg:block"><div className={panel}><Radio className="mb-2 size-5 text-cyan-300"/><p className="text-xs uppercase tracking-widest text-cyan-200">JARVIS state</p><p className="mt-2 text-sm">{state}</p><p className="mt-1 text-xs text-slate-400">Chat read-only · Task execution</p></div></div>
    </aside>
    <main className="min-w-0 space-y-3 p-3 sm:p-5">
      <header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] uppercase tracking-[.22em] text-cyan-400">Saya Owl Academy / Admin</p><h1 className="mt-1 text-xl font-semibold sm:text-2xl">JARVIS AI Employee</h1></div><div className="flex items-center gap-3"><span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs text-amber-200">Intelligence · Controlled tasks</span><div className="text-right text-xs text-slate-400"><div>{now?.toLocaleDateString("en-GB",{timeZone:"Asia/Yangon",day:"numeric",month:"short",year:"numeric"}) ?? "Myanmar time"}</div><div className="font-mono text-lg text-cyan-300">{now?.toLocaleTimeString("en-GB",{timeZone:"Asia/Yangon"}) ?? "—"}</div></div><ShieldCheck className="size-6 text-cyan-300" aria-label="Admin workspace"/></div></header>
      {renderAcademy&& (academySection||lastAcademy) && <div hidden={!academySection} className="min-w-0"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-slate-400">Academy workspace · {academySection?.name??""}</p><button className={link} onClick={()=>setAssistantOpen(v=>!v)}>{assistantOpen?"Hide JARVIS":"Ask JARVIS"}</button></div><div className={assistantOpen?"grid min-w-0 gap-3 2xl:grid-cols-[minmax(0,1fr)_360px]":"min-w-0"}><div className="jarvis-academy-panel min-w-0 rounded-xl">{renderAcademy(academySection?.id??lastAcademy!)}</div>{assistantOpen&&academySection&&<Panel title="JARVIS assistant"><p className="mb-3 text-xs text-slate-400">Page context: {academySection.name}. Specify grade and unit in your command.</p>{composer}</Panel>}</div></div>}
      {academySection ? null : section === "Command Center" ? <>
        <div className="grid gap-3 xl:grid-cols-[1.45fr_1fr]"><Core status={state}/><Panel title="Work-state summary"><div className="grid grid-cols-2 gap-2">{metrics.map(s=><div key={s.label} className="rounded-lg border border-cyan-400/15 bg-[#041321] p-3"><p className="text-xs text-slate-400">{s.label}</p><p className="mt-2 text-xl font-semibold text-cyan-200">{s.value??"—"}</p><p className="text-[10px] text-slate-500">{s.value==null?"Unavailable":"Catalog metadata"}</p></div>)}</div></Panel></div>
        <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-4">
          <Panel title="Now working on"><p className="text-sm text-slate-300">{state}</p><p className="mt-2 text-xs text-slate-400">Whiteboard missions are available in Tasks.</p><button onClick={() => select("Tasks")} className={link + " mt-3"}>View tasks</button></Panel>
          <Panel title="Mission timeline"><div className="space-y-3">{["Inspect project","Plan tasks","Execute tools","Verify results","Request approval"].map(s => <div key={s} className="flex items-center gap-2 text-sm text-slate-400"><span className="size-2 rounded-full border border-slate-500"/>{s}<span className="ml-auto text-xs">—</span></div>)}</div></Panel>
          <Panel title="Grade 12 overview">{grade12?<div className="space-y-2 text-xs text-slate-300"><p>{grade12.approvedAudio} / {grade12.catalogClips} catalog clips have approved audio metadata.</p><p>{grade12.missingApprovedAudio} without approved audio.</p><p>Whiteboards require unit inspection.</p></div>:<Empty>Audio catalog unavailable.</Empty>}<button onClick={()=>select("Knowledge Base")} className={link+" mt-3"}>Inspect units</button><button onClick={()=>select("Teacher Setup")} className={link + " mt-3"}><BookOpen className="size-4"/>Teacher Setup</button></Panel>
          <Panel title="Quick commands"><div className="space-y-2">{quick.map(s => <button key={s} onClick={() => prepare(s)} className={link + " w-full text-left"}><Zap className="size-4 shrink-0"/>{s}</button>)}</div></Panel>
        </div>
        <div className="grid gap-3 md:grid-cols-2"><Panel title="System monitor"><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{["Queue","Storage","Token usage","Worker health"].map(s => <div key={s} className="text-center"><div className="mx-auto grid size-16 place-items-center rounded-full border-4 border-cyan-400/15 font-mono text-xl text-slate-400">—</div><p className="mt-2 text-xs text-slate-300">{s}</p><p className="text-[10px] text-slate-500">Unavailable</p></div>)}</div></Panel><Panel title="Live intelligence feed"><div className="space-y-2 text-sm text-slate-300">{snapshot&&<p>Snapshot read: {new Date(snapshot.checkedAt).toLocaleString("en-GB",{timeZone:"Asia/Yangon"})}</p>}{lastRun&&<p>Latest run: {lastRun.model??"Unavailable"} · {lastRun.tools.join(", ")||"No tools"}</p>}{query.isError&&<p role="alert" className="text-amber-200">Snapshot request failed.</p>}<button onClick={()=>void query.refetch()} disabled={query.isFetching} className={link}>{query.isFetching?"Refreshing…":"Refresh project data"}</button><p className="text-xs text-slate-400">Current page events only; no persistent activity stream.</p></div></Panel></div>
        <Panel title="Command interface">{composer}</Panel><Panel title="Project intelligence">{inspector}<p className="mt-3 text-xs text-slate-400">{snapshot?.limitation}</p></Panel>
      </> : <><Panel title={section}>{section === "AI Employee" ? composer : section === "Knowledge Base" ? inspector : section === "Tasks" ? <JarvisMissionControl proposal={missionProposal} onClearProposal={()=>setMissionProposal(null)} onSelectScope={setMissionContext}/> : section === "Reports" ? <div className="space-y-2"><p className="text-xs text-slate-400">Discovered catalog gaps, not queued agent tasks.</p>{!audio?<Empty>Audio catalog unavailable.</Empty>:discovered.length?discovered.map(u=><div key={u.grade+":"+u.unit} className="rounded-lg border border-cyan-400/15 p-3 text-sm"><p className="text-cyan-200">Grade {u.grade} · Unit {u.unit}</p><p className="text-xs text-slate-300">{u.missingApprovedAudio} without approved audio · {u.scriptDrafts} script drafts · {u.failedClips} failed clips</p></div>):<Empty>No gaps in known audio catalog metadata. This does not establish curriculum completion.</Empty>}<button onClick={()=>void query.refetch()} className={link} disabled={query.isFetching}>Refresh</button></div> : section === "Tools & Skills" ? <div className="space-y-3">{tools.map(t => <button className={link} key={t.title} onClick={()=>select(t.title==="Teaching Setup"?"Teacher Setup":t.title)}><t.icon className="size-4"/>{t.title}</button>)}<Empty>Available AI tools: project snapshot and scoped unit inspection. Chat tools are read-only; confirmed whiteboard missions are available in Tasks.</Empty></div> : section === "Agents" ? <div className="grid gap-3 sm:grid-cols-2">{["Content","Audio","Whiteboard","Quality","System","Finance","Memory","Developer"].map(s => <div className="rounded-lg border border-cyan-400/20 p-3" key={s}><p>{s} Agent</p><p className="mt-1 text-xs text-slate-400">{s==="Whiteboard"?"Connected · Tasks":"Not connected"}</p></div>)}</div> : section === "Settings" ? <div className="space-y-3"><p className="flex items-center gap-2 text-sm"><ShieldCheck className="size-4 text-cyan-300"/>Admin-only workspace</p><Panel title="AI Provider Diagnostics"><p className="mb-3 text-xs text-slate-400">Run a small text or isolated tool test. Tests use provider quota but no project data or content changes. API keys are never displayed.</p><div className="grid gap-3 sm:grid-cols-2">{(["OpenRouter","Kilo"] as const).map(provider=><div key={provider} className="space-y-3 rounded-lg border border-cyan-400/20 p-3"><p className="font-medium text-cyan-200">{provider}</p><p className="break-all text-xs text-slate-400">Configured route: {snapshot?.providers.find(p=>p.provider===provider)?.model??"Not configured / unavailable"}</p>{(["text","tool"] as const).map(mode=>{const key=provider+":"+mode;const result=diagnostics[key];return <div key={mode} className="space-y-2"><button disabled={!!diagnosticBusy||busy} onClick={()=>void runDiagnostic(provider,mode)} className={link+" w-full disabled:opacity-40"}>{diagnosticBusy===key?"Testing…":mode==="text"?"Test text connection":"Test tool calling"}</button>{result&&<div role="status" className="space-y-1 text-xs"><p className={result.ok?"text-emerald-300":"text-amber-200"}>{result.ok?"PASS":"FAIL"} · {result.ms} ms</p><p className="text-slate-300">{result.detail}</p><p className="text-slate-400">API key: {result.keyConfigured?"Configured":"Missing"}</p>{result.actualModel&&<p className="break-all text-slate-400">Returned model: {result.actualModel}</p>}</div>}</div>;})}</div>)}</div>{diagnosticError&&<p role="alert" className="mt-3 text-sm text-amber-200">{diagnosticError}</p>}</Panel><Empty>Read-only tools only. Native agent attempts use up to four model steps and two unit inspections. Simple greetings use text only. Kilo automatic routing uses server-grounded text analysis; native tools can be enabled for a verified explicit free model. OpenRouter first, Kilo second, Gemini only when explicitly enabled. Free model routes only on OpenRouter and Kilo. Whiteboard missions use saved tasks and explicit batch execution. Background workers, further approval settings and Telegram are deferred.</Empty></div> : <Empty>{section} data is not connected. This page is prepared for future integration.</Empty>}</Panel><button className={link} onClick={() => select("Command Center")}><ArrowLeft className="size-4"/>Return to command center</button></>}
      <footer className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-400/15 px-3 py-2 text-xs text-slate-400"><span className="flex items-center gap-2"><Activity className="size-4 text-cyan-400"/>{state}</span><span>Telegram: deferred</span><span>Admin workspace</span></footer>
    </main>
  </div>;
}
