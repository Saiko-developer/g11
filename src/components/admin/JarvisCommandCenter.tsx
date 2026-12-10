import { useEffect, useState, type ReactNode } from "react";
import { Activity, ArrowLeft, AudioLines, BookOpen, Bot, Calendar, ClipboardList, Database, LayoutDashboard, ListTodo, Radio, Send, Settings, ShieldCheck, Sparkles, Wrench, Zap } from "lucide-react";

const panel = "rounded-xl border border-cyan-400/20 bg-[#071b2c] p-4 shadow-[0_0_20px_rgba(6,182,212,0.05)]";
const link = "flex items-center gap-2 rounded-lg border border-cyan-400/20 bg-cyan-400/5 px-3 py-2.5 text-sm text-cyan-100 hover:bg-cyan-400/15 focus-visible:outline-2 focus-visible:outline-cyan-300";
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

function Core() {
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
    <div className="relative text-center"><div className="text-4xl font-semibold tracking-[.22em] text-cyan-200 sm:text-5xl" style={{textShadow:"0 0 24px #0891b2"}}>JARVIS</div><p className="mt-3 text-xs tracking-[.25em] text-cyan-300">ADMIN AI EMPLOYEE</p><p className="mt-6 text-xs text-slate-300">Interface ready · Engine not connected</p></div>
  </div>;
}

export function JarvisCommandCenter() {
  const [section, setSection] = useState<string>("Command Center");
  const [now, setNow] = useState<Date | null>(null);
  const [command, setCommand] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => { setNow(new Date()); const timer = window.setInterval(() => setNow(new Date()), 1000); return () => window.clearInterval(timer); }, []);
  const select = (name: string) => { setSection(name); setNotice(""); };
  const prepare = (value: string) => { setCommand(value); setSection("AI Employee"); setNotice("Draft only. Agent execution will be connected in a later phase."); };
  const tools = [
    { title: "Teaching Setup", href: "/admin?panel=teaching", icon: BookOpen },
    { title: "Audio Manager", href: "/admin?panel=audio", icon: AudioLines },
    { title: "AI services", href: "/admin", icon: Settings },
  ];
  const quick = ["Check unfinished Grade 12 work", "Generate missing whiteboards", "Generate missing audio", "Review failed jobs", "Prepare daily report"];
  const composer = <form onSubmit={e => { e.preventDefault(); if (command.trim()) setNotice("Command prepared locally. No task has been submitted or executed; the agent engine is not connected."); }} className="space-y-3"><label htmlFor="jarvis-command" className="text-xs uppercase tracking-wider text-cyan-200">Talk to JARVIS</label><textarea id="jarvis-command" value={command} onChange={e => setCommand(e.target.value)} placeholder="Hey JARVIS, check unfinished Grade 12 work…" rows={3} className="w-full resize-y rounded-lg border border-cyan-400/25 bg-[#041321] p-3 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-2 focus:outline-cyan-400"/><button type="submit" disabled={!command.trim()} className={link + " disabled:opacity-40"}><Send className="size-4"/>Prepare command</button>{notice && <p role="status" className="text-sm text-amber-200">{notice}</p>}</form>;
  return <div className="min-h-screen bg-[#03101e] text-slate-100 lg:grid lg:grid-cols-[220px_minmax(0,1fr)]">
    <aside className="border-b border-cyan-400/20 bg-[#061626] p-4 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:overflow-y-auto lg:border-b-0 lg:border-r">
      <a href="/admin" className="mb-5 flex items-center gap-2 text-xs text-slate-400 hover:text-cyan-200"><ArrowLeft className="size-4"/>Academy admin</a>
      <div className="mb-6 flex items-center gap-3"><span className="grid size-10 place-items-center rounded-full border border-cyan-400/60 bg-cyan-400/10 shadow-[0_0_18px_rgba(34,211,238,.22)]"><Bot className="size-5 text-cyan-300"/></span><div><strong className="tracking-[.22em] text-cyan-200">JARVIS</strong><p className="text-[10px] uppercase tracking-wider text-slate-400">Command Center</p></div></div>
      <nav aria-label="JARVIS navigation" className="flex gap-1 overflow-x-auto lg:flex-col">{navigation.map(item => <button key={item.name} type="button" aria-current={section === item.name ? "page" : undefined} onClick={() => select(item.name)} className={"flex shrink-0 items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-cyan-300 " + (section === item.name ? "border border-cyan-400/40 bg-cyan-400/10 text-cyan-100" : "text-slate-400 hover:bg-cyan-400/5 hover:text-cyan-100")}><item.icon className="size-4"/>{item.name}</button>)}</nav>
      <div className="mt-auto hidden pt-6 lg:block"><div className={panel}><Radio className="mb-2 size-5 text-cyan-300"/><p className="text-xs uppercase tracking-widest text-cyan-200">JARVIS state</p><p className="mt-2 text-sm">Not connected</p><p className="mt-1 text-xs text-slate-400">No live agent telemetry</p></div></div>
    </aside>
    <main className="min-w-0 space-y-3 p-3 sm:p-5">
      <header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] uppercase tracking-[.22em] text-cyan-400">Saya Owl Academy / Admin</p><h1 className="mt-1 text-xl font-semibold sm:text-2xl">JARVIS AI Employee</h1></div><div className="flex items-center gap-3"><span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs text-amber-200">UI phase</span><div className="text-right text-xs text-slate-400"><div>{now?.toLocaleDateString("en-GB",{timeZone:"Asia/Yangon",day:"numeric",month:"short",year:"numeric"}) ?? "Myanmar time"}</div><div className="font-mono text-lg text-cyan-300">{now?.toLocaleTimeString("en-GB",{timeZone:"Asia/Yangon"}) ?? "—"}</div></div><ShieldCheck className="size-6 text-cyan-300" aria-label="Admin workspace"/></div></header>
      {section === "Command Center" ? <>
        <div className="grid gap-3 xl:grid-cols-[1.45fr_1fr]"><Core/><Panel title="Work-state summary"><div className="grid grid-cols-2 gap-2">{["Active tasks","Pending approval","Failed jobs","Completed today","AI cost today","Background workers"].map(s => <div key={s} className="rounded-lg border border-cyan-400/15 bg-[#041321] p-3"><p className="text-xs text-slate-400">{s}</p><p className="mt-2 text-xl font-semibold text-cyan-200">—</p><p className="text-[10px] text-slate-500">Not connected</p></div>)}</div></Panel></div>
        <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-4">
          <Panel title="Now working on"><Empty>Task feed not connected. No live task status is available.</Empty><button onClick={() => select("Tasks")} className={link + " mt-3"}>View tasks</button></Panel>
          <Panel title="Mission timeline"><div className="space-y-3">{["Inspect project","Plan tasks","Execute tools","Verify results","Request approval"].map(s => <div key={s} className="flex items-center gap-2 text-sm text-slate-400"><span className="size-2 rounded-full border border-slate-500"/>{s}<span className="ml-auto text-xs">—</span></div>)}</div></Panel>
          <Panel title="Grade 12 overview"><Empty>Completion scanner is not connected. Review actual content in Teaching Setup.</Empty><a href="/admin?panel=teaching" className={link + " mt-3"}><BookOpen className="size-4"/>Teaching Setup</a></Panel>
          <Panel title="Quick commands"><div className="space-y-2">{quick.map(s => <button key={s} onClick={() => prepare(s)} className={link + " w-full text-left"}><Zap className="size-4 shrink-0"/>{s}</button>)}</div></Panel>
        </div>
        <div className="grid gap-3 md:grid-cols-2"><Panel title="System monitor"><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{["Queue","Storage","Token usage","Worker health"].map(s => <div key={s} className="text-center"><div className="mx-auto grid size-16 place-items-center rounded-full border-4 border-cyan-400/15 font-mono text-xl text-slate-400">—</div><p className="mt-2 text-xs text-slate-300">{s}</p><p className="text-[10px] text-slate-500">Unavailable</p></div>)}</div></Panel><Panel title="Live intelligence feed"><Empty>No activity stream is connected yet. Future events will show verified actions and errors.</Empty></Panel></div>
        <Panel title="Command interface">{composer}</Panel>
      </> : <><Panel title={section}>{section === "AI Employee" ? composer : section === "Tools & Skills" ? <div className="space-y-3">{tools.map(t => <a className={link} key={t.title} href={t.href}><t.icon className="size-4"/>{t.title === "AI services" ? "Admin dashboard / AI services" : t.title}</a>)}<Empty>Agent tool execution is not connected.</Empty></div> : section === "Agents" ? <div className="grid gap-3 sm:grid-cols-2">{["Content","Audio","Whiteboard","Quality","System","Finance","Memory","Developer"].map(s => <div className="rounded-lg border border-cyan-400/20 p-3" key={s}><p>{s} Agent</p><p className="mt-1 text-xs text-slate-400">Not connected</p></div>)}</div> : section === "Settings" ? <div className="space-y-3"><p className="flex items-center gap-2 text-sm"><ShieldCheck className="size-4 text-cyan-300"/>Admin-only workspace</p><Empty>Agent permissions, execution limits and approval settings will be enabled with the backend. Telegram integration is deferred.</Empty></div> : <Empty>{section} data is not connected. This page is prepared for future integration.</Empty>}</Panel><button className={link} onClick={() => select("Command Center")}><ArrowLeft className="size-4"/>Return to command center</button></>}
      <footer className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-400/15 px-3 py-2 text-xs text-slate-400"><span className="flex items-center gap-2"><Activity className="size-4 text-cyan-400"/>Interface ready · Agent offline</span><span>Telegram: deferred</span><span>Admin workspace</span></footer>
    </main>
  </div>;
}
