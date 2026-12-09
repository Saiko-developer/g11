import { useState } from "react";
import {PaperExpressionBox,PaperPassages,PaperDialogueLine} from "@/components/PaperDialogue";
import {isDialogue} from "@/lib/past-papers/dialogue";
import {useServerFn} from "@tanstack/react-start";
import {useQuery} from "@tanstack/react-query";
import {listPublishedPastPapers,openPublishedPastPaper} from "@/lib/past-papers/student.functions";
import {useAuth} from "@/components/AuthGate";
import { BookOpen, ChevronDown, ClipboardList, GraduationCap, CalendarDays } from "lucide-react";

const modes = [
  { title: "Learn with Saya Owl", description: "မေးခွန်းဖြေဆိုနည်းကို အဆင့်ဆင့် လေ့လာပါ", icon: GraduationCap },
  { title: "Self Practice", description: "ကိုယ်တိုင် ဖြေဆိုပြီး လေ့ကျင့်ပါ", icon: BookOpen },
  { title: "Exam Mode", description: "စာမေးပွဲပုံစံဖြင့် လေ့ကျင့်ပါ", icon: ClipboardList },
];
export function PastPaperCenter() {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState("all");
  const {session}=useAuth();
  const list=useServerFn(listPublishedPastPapers),load=useServerFn(openPublishedPastPaper);
  const [id,setId]=useState<string|null>(null);
  const papers=useQuery({queryKey:["published-grade12-papers",session?.user.id],queryFn:()=>list(),enabled:open&&!!session,retry:false,staleTime:0});
  const detail=useQuery({queryKey:["published-grade12-paper",session?.user.id,id],queryFn:()=>load({data:id!}),enabled:open&&!!session&&!!id,retry:false,staleTime:0});
  return <section className="overflow-hidden rounded-2xl border border-primary/30 bg-card">
    <button type="button" aria-expanded={open} aria-controls="grade12-past-papers" onClick={()=>setOpen(v=>!v)} className="flex w-full items-center gap-3 p-4 text-left hover:bg-primary/5">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><BookOpen className="size-5" /></span>
      <span className="min-w-0 flex-1"><span className="block font-semibold">Past Paper Mastery</span><span className="block text-xs text-muted-foreground" lang="my">စာမေးပွဲမေးခွန်းဟောင်းများ</span></span>
      <ChevronDown className={`size-5 shrink-0 text-muted-foreground transition-transform ${open?"rotate-180":""}`} aria-hidden="true" />
    </button>
    {open && <div id="grade12-past-papers" className="space-y-4 border-t p-4">
      <p className="text-sm text-muted-foreground" lang="my">စစ်ဆေးအတည်ပြုထားသော မေးခွန်းလွှာများကို ဖတ်ရှုနိုင်ပါသည်။</p>
      <label className="flex items-center gap-2 text-sm font-medium"><CalendarDays className="size-4 text-primary" /> Exam year <select value={year} onChange={e=>{setYear(e.target.value);setId(null);}} className="ml-auto rounded-lg border bg-background p-2"><option value="all">All years</option>{["2024","2025","2026"].map(y=><option key={y}>{y}</option>)}</select></label>
      <div className="grid gap-2 sm:grid-cols-3">{modes.map(({title,description,icon:Icon})=><div key={title} className="rounded-xl border bg-muted/20 p-3"><Icon className="size-5 text-primary" /><h3 className="mt-2 text-sm font-semibold">{title}</h3><p lang="my" className="mt-1 text-xs text-muted-foreground">{description}</p><p className="mt-2 text-xs text-muted-foreground">Coming soon</p></div>)}</div>
      {!session?<p>Please sign in to browse past papers.</p>:papers.isFetching?<p>Loading papers…</p>:papers.error?<p role="alert">{papers.error.message}</p>:<div className="space-y-2">{(papers.data??[]).filter(p=>year==="all"||String(p.exam_year)===year).map(p=><button type="button" key={p.id} onClick={()=>setId(p.id)} className="w-full rounded-xl border p-3 text-left hover:bg-muted">{p.exam_year} · {p.region} · {p.paper_code} · {p.paper_type==="official_sample"?"Official sample":"Matriculation"}</button>)}{!(papers.data??[]).some(p=>year==="all"||String(p.exam_year)===year)&&<p>No published papers for this year.</p>}</div>}
      {id&&detail.isFetching?<p>Loading paper…</p>:id&&detail.error?<p role="alert">{detail.error.message}</p>:id&&detail.data&&<article className="space-y-3 rounded-xl border p-4"><h3 className="font-semibold">{detail.data.year} · {detail.data.region} · {detail.data.paperCode}</h3>{detail.data.sections.map(s=><details key={s.key}><summary className="font-semibold">{s.key}</summary><p className="whitespace-pre-wrap">{s.instructions}</p><PaperExpressionBox section={s}/><PaperPassages section={s}/>{s.questions.map(q=><div key={q.number} className="my-2"><span className="text-xs text-muted-foreground">{q.number}. {q.marks===null?"":`(${q.marks} marks)`}</span>{isDialogue(s)?<PaperDialogueLine text={q.text}/>:<p className="whitespace-pre-wrap">{q.text}</p>}</div>)}</details>)}</article>}
    </div>}
  </section>;
}
