import { useState } from "react";
import {PastPaperPractice} from "./PastPaperPractice";
import {Button} from "@/components/ui/button";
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
  const [mode,setMode]=useState<"view"|"practice">("view");
  const [section,setSection]=useState<string|null>(null);
  const [region,setRegion]=useState("all");
  function choose(paperId:string,nextMode:"view"|"practice"){setSection(null);setMode(nextMode);setId(paperId);}
  function start(s:string|null){setSection(s);setMode("practice");}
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
      <label className="flex items-center gap-2 text-sm font-medium"><CalendarDays className="size-4 text-primary" /> Exam year <select value={year} onChange={e=>{setYear(e.target.value);setRegion("all");setId(null);}} className="ml-auto rounded-lg border bg-background p-2"><option value="all">All years</option>{[...new Set([...(papers.data??[]).map(p=>String(p.exam_year)),"2024","2025","2026"])].sort((a,b)=>Number(b)-Number(a)).map(y=><option key={y}>{y}</option>)}</select></label>
      <div className="grid gap-2 sm:grid-cols-3">{modes.map(({title,description,icon:Icon})=><div key={title} className="rounded-xl border bg-muted/20 p-3"><Icon className="size-5 text-primary" /><h3 className="mt-2 text-sm font-semibold">{title}</h3><p lang="my" className="mt-1 text-xs text-muted-foreground">{description}</p><p className="mt-2 text-xs text-muted-foreground">{title==="Self Practice"?"Available":"Coming soon"}</p></div>)}</div>
      <label className="flex items-center gap-2 text-sm">Region<select value={region} onChange={e=>{setRegion(e.target.value);setId(null);}} className="ml-auto rounded-lg border bg-background p-2"><option value="all">All regions</option>{[...new Set((papers.data??[]).filter(p=>year==="all"||String(p.exam_year)===year).map(p=>p.region))].sort().map(r=><option key={r}>{r}</option>)}</select></label>
      {!session?<p>Please sign in to browse past papers.</p>:papers.isFetching&&!papers.data?<p>Loading papers…</p>:papers.error?<p role="alert">{papers.error.message}</p>:<div className="space-y-2">{(papers.data??[]).filter(p=>(year==="all"||String(p.exam_year)===year)&&(region==="all"||p.region===region)).map(p=><div key={p.id} className="rounded-xl border p-3 space-y-2"><p className="font-semibold">{p.exam_year} Grade 12 English · {p.region}</p><p className="text-xs text-muted-foreground">{p.paper_code} · {p.paper_type==="official_sample"?"Official sample":"Matriculation"}</p><div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={()=>choose(p.id,"view")}>View question paper</Button><Button size="sm" onClick={()=>choose(p.id,"practice")}>Start practice</Button></div></div>)}{!(papers.data??[]).some(p=>(year==="all"||String(p.exam_year)===year)&&(region==="all"||p.region===region))&&<p>No published papers for this selection.</p>}</div>}
      {session&&id&&detail.isFetching&&!detail.data?<p>Loading paper…</p>:session&&id&&detail.error?<p role="alert">{detail.error.message}</p>:session&&id&&detail.data&&(mode==="practice"?<PastPaperPractice key={JSON.stringify([session.user.id,id,detail.data.revision,section])} paper={detail.data} id={id} initialSection={section} onExit={()=>setMode("view")}/>:<article className="space-y-3 rounded-xl border p-4"><h3 className="font-semibold">{detail.data.year} · {detail.data.region} · {detail.data.paperCode}</h3><p className="text-xs text-muted-foreground">{detail.data.totalMarks===null?"Marks not recorded":detail.data.totalMarks+" marks"} · {detail.data.durationMinutes===null?"Duration not recorded":detail.data.durationMinutes+" minutes"}</p><Button onClick={()=>start(null)}>Practice all questions</Button>{detail.data.sections.map(s=><details key={s.key} className="rounded-lg border p-3"><summary className="cursor-pointer font-semibold">{s.key} · {s.questions.length} questions</summary><p className="mt-2 whitespace-pre-wrap text-sm">{s.instructions}</p><Button size="sm" variant="outline" onClick={()=>start(s.key)}>Practice this section</Button><PaperExpressionBox section={s}/><PaperPassages section={s}/>{s.questions.map(q=><div key={q.number} className="my-3 border-t pt-2"><span className="text-xs text-muted-foreground">{q.number}. {q.marks===null?"":`(${q.marks} marks)`}</span>{isDialogue(s)?<PaperDialogueLine text={q.text}/>:<p className="whitespace-pre-wrap">{q.text}</p>}</div>)}</details>)}</article>)}

    </div>}
  </section>;
}
