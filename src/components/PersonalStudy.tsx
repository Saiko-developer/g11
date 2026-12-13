import { useEffect, useState, type ReactNode } from "react";
import { BookOpen, CalendarDays, ClipboardCheck, PenLine } from "lucide-react";
import { useAuth } from "@/components/AuthGate";
import { getLearning, putLearning } from "@/lib/offline-learning";

export type StudyTab = "study" | "learn" | "practice" | "exam";
export const studyTabs = [
  { id: "study", label: "My Study", Icon: CalendarDays },
  { id: "learn", label: "Learn", Icon: BookOpen },
  { id: "practice", label: "Practice", Icon: PenLine },
  { id: "exam", label: "Exams", Icon: ClipboardCheck },
] as const;
const sections = ["Reading", "Vocabulary", "Grammar", "Listening", "Speaking", "Poems", "Writing", "Textbook Reviews"] as const;
type Profile = { weak: string[]; focus: string[]; coverage: string; minutes: number };
const initial: Profile = { weak: [], focus: [], coverage: "", minutes: 30 };
const tile = "flex min-h-11 items-center justify-center gap-1 rounded-lg px-1 py-2 text-xs font-semibold sm:text-sm";
export function StudyNavigation({ tab, onChange }: { tab: StudyTab; onChange: (tab: StudyTab) => void }) {
  return <nav aria-label="Learning areas" className="grid w-full min-w-0 grid-cols-4 gap-1 rounded-xl border bg-card p-1">{studyTabs.map(({id,label,Icon}) => <button key={id} type="button" aria-current={tab===id?"page":undefined} onClick={()=>{if(tab!==id)onChange(id);}} className={tile+" min-w-0 whitespace-nowrap flex-col sm:flex-row focus-visible:outline-2 focus-visible:outline-primary "+(tab===id?"bg-primary text-primary-foreground":"hover:bg-muted")}><Icon aria-hidden="true" className="size-4 shrink-0"/>{label}</button>)}</nav>;
}
export function StudyPanel({ grade, revision, onLearn, onPractice, onExam }: { grade: 10|11|12; revision?: ReactNode; onLearn:()=>void; onPractice:()=>void; onExam:()=>void }) {
  const {account}=useAuth();
  return <ProfilePanel key={account?.id??"guest"} uid={account?.id} grade={grade} revision={revision} onLearn={onLearn} onPractice={onPractice} onExam={onExam}/>;
}
function ProfilePanel({uid,grade,revision,onLearn,onPractice,onExam}:{uid?:string;grade:10|11|12;revision?:ReactNode;onLearn:()=>void;onPractice:()=>void;onExam:()=>void}){
  const [profile,setProfile]=useState<Profile>(initial),[ready,setReady]=useState(false),[editing,setEditing]=useState(true),[error,setError]=useState(""),[saving,setSaving]=useState(false);
  const [tab,setTab]=useState<"today"|"weekly"|"monthly"|"analysis">("today");
  const key="personal-study-profile:"+grade;
  useEffect(()=>{let alive=true;if(!uid){setReady(true);return;}void getLearning<Profile>(uid,"snapshot",key).then(p=>{if(alive){if(p){setProfile(p);setEditing(false);}setReady(true);}},()=>{if(alive){setError("Could not load your profile.");setReady(true);}});return()=>{alive=false;};},[uid,key]);
  async function save(){if(!uid||saving)return;setSaving(true);setError("");try{await putLearning(uid,"snapshot",key,profile);const stored=await getLearning<Profile>(uid,"snapshot",key);if(!stored||JSON.stringify(stored)!==JSON.stringify(profile))throw new Error("Profile not saved");setEditing(false);}catch{setError("Could not save your profile. Please try again.");}finally{setSaving(false);}}
  const toggle=(field:"weak"|"focus",value:string)=>setProfile(p=>({...p,[field]:p[field].includes(value)?p[field].filter(s=>s!==value):[...p[field],value]}));
  if(!uid)return <section className="rounded-xl border bg-card p-4 space-y-2"><h2 className="font-semibold">My Study</h2><p className="text-sm text-muted-foreground">Sign in to save your learning profile. You can still browse lessons.</p><button className={tile+" bg-primary text-primary-foreground px-4"} onClick={onLearn}>Browse lessons</button></section>;
  if(!ready)return <section role="status" className="min-h-40 rounded-xl border bg-card p-4 text-sm text-muted-foreground">Loading your learning profile…</section>;
  return <section className="space-y-3">
    <header><h2 className="text-xl font-bold">My Study</h2><p className="text-sm text-muted-foreground" lang="my">နေ့စဉ် သင်ယူပြီး တဖြည်းဖြည်း တိုးတက်လာစေဖို့</p></header>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    {editing?<form onSubmit={e=>{e.preventDefault();void save();}} className="space-y-4 rounded-xl border bg-card p-4">
      <h3 className="font-semibold">Your learning profile · Grade {grade}</h3>
      <p className="text-sm text-muted-foreground">Tell us a little about your learning. No entrance test is required.</p>
      {(["weak","focus"] as const).map(field=><fieldset key={field} className="space-y-2"><legend className="text-sm font-semibold">{field==="weak"?"Which sections feel difficult?":"Which sections would you like to focus on?"}</legend><div className="grid grid-cols-2 gap-2">{sections.map(s=><label key={s} className="flex min-h-11 items-center gap-2 rounded-lg border p-2 text-sm"><input type="checkbox" checked={profile[field].includes(s)} onChange={()=>toggle(field,s)}/>{s}</label>)}</div><p className="text-xs text-muted-foreground">Leave blank if you are not sure.</p></fieldset>)}
      <label className="block space-y-1 text-sm font-medium">How much have you learned?<select className="block w-full rounded-lg border bg-background p-2" value={profile.coverage} onChange={e=>setProfile(p=>({...p,coverage:e.target.value}))}><option value="">Not sure / prefer not to say</option><option value="new">Just starting</option><option value="some">Some lessons completed</option><option value="all">Whole syllabus covered</option></select></label>
      <label className="block space-y-1 text-sm font-medium">Daily study time<select className="block w-full rounded-lg border bg-background p-2" value={profile.minutes} onChange={e=>setProfile(p=>({...p,minutes:Number(e.target.value)}))}>{[15,30,60,90,120].map(n=><option key={n} value={n}>{n} minutes</option>)}</select></label>
      <button disabled={saving} className={tile+" w-full bg-primary text-primary-foreground"} type="submit">{saving?"Saving…":"Save learning profile"}</button>
    </form>:<>
      <div className="rounded-xl border bg-card p-3 flex items-center justify-between gap-2"><span className="text-sm font-medium">{profile.minutes} min/day · Grade {grade}</span><button type="button" className="text-sm font-semibold text-primary" onClick={()=>setEditing(true)}>Edit profile</button></div>
      <div className="grid grid-cols-4 gap-1 rounded-xl border bg-card p-1">{(["today","weekly","monthly","analysis"] as const).map(t=><button key={t} type="button" aria-pressed={tab===t} onClick={()=>setTab(t)} className={tile+" capitalize "+(tab===t?"bg-primary text-primary-foreground":"hover:bg-muted")}>{t}</button>)}</div>
      {tab==="today"?<div className="space-y-3"><div className="rounded-xl border bg-card p-4 space-y-2"><h3 className="font-semibold">Today's learning</h3><p className="text-sm text-muted-foreground">Start with your selected focus: {profile.focus.join(", ")||"all sections"}. Continue practising other skills too.</p><div className="flex flex-wrap gap-2"><button type="button" onClick={onLearn} className={tile+" border px-3"}>Learn</button><button type="button" onClick={onPractice} className={tile+" border px-3"}>Practice</button></div><p className="text-xs text-muted-foreground">Automatic daily missions are not enabled yet.</p></div>{revision&&<div className="space-y-2"><h3 className="font-semibold">Smart Revision</h3>{revision}</div>}</div>:tab==="analysis"?<div className="rounded-xl border bg-card p-4 space-y-2"><h3 className="font-semibold">Learning analysis</h3><p className="text-sm text-muted-foreground">Your self-reported difficulties: {profile.weak.join(", ")||"Not identified yet"}. These are preferences, not assessed skill levels.</p><p className="text-sm text-muted-foreground">Assessment-based analysis is not enabled yet.</p></div>:<div className="rounded-xl border bg-card p-4 space-y-2"><h3 className="font-semibold">{tab==="weekly"?"Weekly":"Monthly"} learning and assessment</h3><p className="text-sm text-muted-foreground">Scheduled assessments will cover learned content once the learning engine is enabled. Existing exams remain available.</p><button type="button" onClick={onExam} className={tile+" border px-3"}>Browse exams</button></div>}
    </>}
    <p className="text-xs text-muted-foreground">Learning profile is saved on this device. Automatic planning and cross-device profile sync are planned for the next phase.</p>
  </section>;
}
