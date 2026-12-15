import { AccountExamPapers } from "@/components/SavedExamPapers";
import { SectionIcon, UnitCompletionRing } from "@/components/lesson/LessonCompletion";
import { grade11RevisionContext } from "@/lib/grade11Revision";
import { Grade11GrammarVideos } from "./Grade11GrammarVideos";
import { Grade11ReviewView, Grade11PoemView } from "@/components/grade11/Grade11Revision";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ListChecks,
  Sparkles,
} from "lucide-react";
import { Grade11TextLesson, hasGrade11Text } from "@/components/grade11/Grade11TextLesson";
import { Grade11PopupTutor } from "./Grade11PopupTutor";
import { G11_SYLLABUS, pageUrl, type G11SkillKind } from "@/data/grade11/syllabus";

const GROUPS: { title: string; hint: string; kinds: G11SkillKind[] }[] = [
  { title: "Receptive Skills", hint: "Take language in", kinds: ["listening", "reading"] },
  { title: "Productive Skills", hint: "Put language out", kinds: ["speaking", "writing"] },
  { title: "Knowledge about Language", hint: "Build the system", kinds: ["vocabulary", "grammar"] },
];

type View = {
  extra?: "review" | "poem";
  revisionNumber?: number;
  eyebrow: string;
  title: string;
  detail?: string;
  pages: number[];
  list?: boolean;
  unit?: number;
  kind?: G11SkillKind;
};

export function Grade11CurriculumExplorer({ showExams = true }: { showExams?: boolean } = {}) {
  const [openUnit, setOpenUnit] = useState<number | null>(1);
  const [browse,setBrowse]=useState<"unit"|"section">("unit");
  const [category,setCategory]=useState<string|null>(null);
  const [view, setView] = useState<View | null>(null);

  if (view) {
    return (
      <div>
        <button
          type="button"
          onClick={() => setView(null)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" /> Back to lessons
        </button>
        <header className="mt-4 flex items-start gap-4 rounded-2xl border border-border bg-card p-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            {view.list ? <ListChecks className="h-5 w-5" /> : <BookOpen className="h-5 w-5" />}
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              {view.eyebrow}
            </p>
            <h2 className="text-xl font-bold tracking-tight md:text-2xl">{view.title}</h2>
            {view.detail && <p className="mt-1 text-sm text-muted-foreground">{view.detail}</p>}
          </div>
        </header>
        {view.extra ? (
          <div className="mt-5" data-saya-home-section>
            {view.extra === "review" ? (
              <Grade11ReviewView number={view.revisionNumber} />
            ) : (
              <Grade11PoemView number={view.revisionNumber} />
            )}
          </div>
        ) : view.unit && view.kind && hasGrade11Text(view.unit) ? (
          <div data-saya-home-section>
            <Grade11TextLesson unit={view.unit} kind={view.kind} />
          </div>
        ) : view.pages.length > 0 ? (
          <div className="mt-5 space-y-4">
            {view.pages.map((n) => (
              <figure key={n} className="overflow-hidden rounded-2xl border border-border bg-card">
                <img
                  src={pageUrl(n)}
                  alt={`Grade 11 English textbook page ${n}`}
                  loading="lazy"
                  className="w-full"
                />
                <figcaption className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
                  Textbook PDF page {n}
                </figcaption>
              </figure>
            ))}
          </div>
        ) : (
          <div className="mt-5 rounded-2xl border border-dashed border-border bg-muted/40 p-6 text-center text-sm text-muted-foreground">
            🔜 ဒီအပိုင်းကို ဖတ်စာအုပ် Part 2 ရရှိပြီးနောက် ထည့်သွင်းပေးပါမည်။
          </div>
        )}
        {view.kind === "grammar" && view.unit && !hasGrade11Text(view.unit) && (
          <Grade11GrammarVideos unit={view.unit} />
        )}
        <Link
          to="/tutor"
          className="mt-5 inline-flex rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
        >
          🦉 ဆရာဇီးကွက်ကို မေးမည်
        </Link>
        {view.unit && view.kind ? (
          <Grade11PopupTutor key={`${view.unit}:${view.kind}`} unit={view.unit} kind={view.kind} />
        ) : (
          <Grade11PopupTutor
            key={`${view.eyebrow}:${view.title}`}
            lessonContext={
              view.extra
                ? grade11RevisionContext(`${view.extra}-${view.revisionNumber}`)
                : `Grade 11 English · ${view.eyebrow} · ${view.title}`
            }
          />
        )}
        {/* The shared popup receives Grade 11 context and visible section text. */}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {showExams && <>      <Link
        to="/exam-builder"
        search={{ grade: 11 }}
        className="flex items-center justify-between gap-3 rounded-2xl border border-primary/40 bg-primary/5 px-5 py-4 transition hover:bg-primary/10"
      >
        <span className="flex items-center gap-3">
          <Sparkles className="h-5 w-5 shrink-0 text-primary" />
          <span>
            <span className="block text-sm font-bold">Exam Builder with Sayar Owl</span>
            <span className="block text-xs text-muted-foreground">
              Unit များကို ပေါင်းပြီး စိတ်ကြိုက် စာမေးပွဲ ထုတ်ပါ
            </span>
          </span>
        </span>
        <span className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">
          Open
        </span>
      </Link>
      <AccountExamPapers grade={11} /></>}
      <nav aria-label="Browse lessons" className="grid grid-cols-2 gap-1 rounded-xl border bg-card p-1">{(["unit","section"] as const).map(v=><button key={v} type="button" aria-pressed={browse===v} className={"rounded-lg p-2 text-sm font-semibold "+(browse===v?"bg-primary/10 text-primary":"hover:bg-muted")} onClick={()=>{setBrowse(v);setCategory(null);}}>{v==="unit"?"By Unit":"By Section"}</button>)}</nav>
      {browse==="section"&&<>{!category?<div className="grid gap-2 sm:grid-cols-2">{["reading","listening","grammar","vocabulary","speaking","writing","poems","reviews"].map(c=><button key={c} type="button" className="rounded-xl border bg-card p-4 text-left font-semibold capitalize" onClick={()=>setCategory(c)}>{c==="reviews"?"Textbook Reviews":c}</button>)}</div>:<><button type="button" className="flex items-center gap-2 text-sm text-primary" onClick={()=>setCategory(null)}><ArrowLeft className="size-4"/>All lessons</button><div className="grid gap-2 sm:grid-cols-2">{G11_SYLLABUS.map(node=>{if(node.type==="banner"){if(category!=="poems"&&category!=="reviews")return null;return <button key={node.id} type="button" className="rounded-xl border bg-card p-4 text-left" onClick={()=>setView({eyebrow:category==="poems"?"Poetry":"Revision",title:category==="poems"?node.poem:node.review,pages:category==="poems"?node.poemPages:node.reviewPages,extra:category==="poems"?"poem":"review",revisionNumber:Number(node.id.slice(1))})}>{category==="poems"?node.poem:node.review}</button>;}const skill=node.skills.find(s=>s.kind===category);if(!skill)return null;return <Link key={node.number} to="/grade-11/$unit/$skill" params={{unit:String(node.number),skill:skill.kind}} className="rounded-xl border bg-card p-4"><span className="block text-xs text-muted-foreground">Unit {node.number}</span><span className="font-semibold">{skill.detail}</span></Link>;})}</div></>}</>}
      {browse==="unit"&&G11_SYLLABUS.map((node) => {
        if (node.type === "banner") {
          return (
            <div
              key={node.id}
              className="flex items-center gap-3 rounded-xl border border-dashed border-accent/60 bg-accent/15 px-4 py-2.5"
            >
              <Sparkles className="h-4 w-4 shrink-0 text-accent-foreground" />
              <button
                type="button"
                onClick={() =>
                  setView({
                    eyebrow: "Revision",
                    title: node.review,
                    pages: node.reviewPages,
                    list: true,
                    extra: "review",
                    revisionNumber: Number(node.id.slice(1)),
                  })
                }
                className="cursor-pointer text-xs font-bold uppercase tracking-[0.18em] text-accent-foreground underline-offset-4 hover:underline"
              >
                {node.review}
              </button>
              <span className="h-px flex-1 bg-accent/50" />
              <button
                type="button"
                onClick={() =>
                  setView({
                    eyebrow: "Poetry",
                    title: node.poem,
                    pages: node.poemPages,
                    extra: "poem",
                    revisionNumber: Number(node.id.slice(1)),
                  })
                }
                className="cursor-pointer text-xs font-semibold uppercase tracking-[0.14em] text-accent-foreground underline-offset-4 hover:underline"
              >
                {node.poem}
              </button>
            </div>
          );
        }
        const isOpen = openUnit === node.number;
        return (
          <div
            key={node.number}
            className={`overflow-hidden rounded-2xl border bg-card transition ${isOpen ? "border-primary/40 shadow-md" : "border-border hover:border-primary/30"}`}
          >
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenUnit(isOpen ? null : node.number)}
              className="flex w-full cursor-pointer items-center gap-4 px-5 py-4 text-left"
            >
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold transition ${isOpen ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary"}`}
              >
                {node.number}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  Unit {node.number}
                </span>
                <span className="block truncate text-base font-semibold tracking-tight">
                  {node.title}
                </span>
              </span>
              <UnitCompletionRing grade={11} unit={node.number} />
              <ChevronDown
                className={`h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-300 ${isOpen ? "rotate-180 text-primary" : ""}`}
              />
            </button>
            <div
              className={`grid transition-all duration-300 ease-out ${isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
            >
              <div className="overflow-hidden">
                <div className="grid gap-4 px-5 py-5 md:grid-cols-3">
                  {GROUPS.map((group) => (
                    <div key={group.title}>
                      <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
                        {group.title}
                      </div>
                      <div className="text-[11px] text-muted-foreground">{group.hint}</div>
                      <div className="mt-3 space-y-2">
                        {group.kinds.map((kind) => {
                          const skill = node.skills.find((s) => s.kind === kind)!;
                          return (
                            <Link
                              key={kind}
                              to="/grade-11/$unit/$skill"
                              params={{ unit: String(node.number), skill: kind }}
                              className="group flex w-full cursor-pointer items-start gap-3 rounded-xl border border-primary/40 bg-primary/5 p-3 text-left transition hover:border-primary hover:bg-primary/10 hover:shadow-md"
                            >
                              <SectionIcon grade={11} unit={node.number} skill={kind} />
                              <span className="min-w-0">
                                <span className="block text-xs font-semibold">{skill.label}</span>
                                <span className="block text-xs text-muted-foreground">
                                  {skill.detail}
                                </span>
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
