import { useState } from "react";
import { BookOpen, ChevronDown, ClipboardList, GraduationCap, CalendarDays } from "lucide-react";

const modes = [
  { title: "Learn with Saya Owl", description: "မေးခွန်းဖြေဆိုနည်းကို အဆင့်ဆင့် လေ့လာပါ", icon: GraduationCap },
  { title: "Self Practice", description: "ကိုယ်တိုင် ဖြေဆိုပြီး လေ့ကျင့်ပါ", icon: BookOpen },
  { title: "Exam Mode", description: "စာမေးပွဲပုံစံဖြင့် လေ့ကျင့်ပါ", icon: ClipboardList },
];
export function PastPaperCenter() {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState("all");
  return <section className="overflow-hidden rounded-2xl border border-primary/30 bg-card">
    <button type="button" aria-expanded={open} aria-controls="grade12-past-papers" onClick={()=>setOpen(v=>!v)} className="flex w-full items-center gap-3 p-4 text-left hover:bg-primary/5">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><BookOpen className="size-5" /></span>
      <span className="min-w-0 flex-1"><span className="block font-semibold">Past Paper Mastery</span><span className="block text-xs text-muted-foreground" lang="my">စာမေးပွဲမေးခွန်းဟောင်းများ · ပြင်ဆင်နေဆဲ</span></span>
      <ChevronDown className={`size-5 shrink-0 text-muted-foreground transition-transform ${open?"rotate-180":""}`} aria-hidden="true" />
    </button>
    {open && <div id="grade12-past-papers" className="space-y-4 border-t p-4">
      <p className="text-sm text-muted-foreground" lang="my">မူရင်းမေးခွန်းများကို စစ်ဆေးအတည်ပြုပြီးမှ ဖွင့်လှစ်ပေးပါမည်။ ယခုအချိန်တွင် လေ့ကျင့်ခန်းများ မရရှိသေးပါ။</p>
      <label className="flex items-center gap-2 text-sm font-medium"><CalendarDays className="size-4 text-primary" /> Exam year <select value={year} onChange={e=>setYear(e.target.value)} className="ml-auto rounded-lg border bg-background p-2"><option value="all">All years</option>{["2024","2025","2026"].map(y=><option key={y}>{y}</option>)}</select></label>
      <div className="grid gap-2 sm:grid-cols-3">{modes.map(({title,description,icon:Icon})=><div key={title} className="rounded-xl border bg-muted/20 p-3"><Icon className="size-5 text-primary" /><h3 className="mt-2 text-sm font-semibold">{title}</h3><p lang="my" className="mt-1 text-xs text-muted-foreground">{description}</p><p className="mt-2 text-xs text-muted-foreground">Coming soon</p></div>)}</div>
      <p role="status" className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">Question bank not connected{year==="all"?"":` · ${year}`}.</p>
    </div>}
  </section>;
}
