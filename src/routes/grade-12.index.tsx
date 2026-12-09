import { PastPaperCenter } from "@/components/grade12/PastPaperCenter";
import { AccountExamPapers } from "@/components/SavedExamPapers";
import { StartClassCard } from "@/components/classroom/StartClassCard";
import {
  SectionIcon,
  LessonSection,
  UnitCompletionRing,
} from "@/components/lesson/LessonCompletion";
import {
  TextbookPoem,
  TextbookReview,
  supplementNumbers,
  type SupplementNumber,
} from "@/components/grade12/TextbookSupplement";
import { isAdditionalUnit } from "@/data/grade12/additionalUnits";
import { AdditionalTextbookLesson } from "@/components/grade12/AdditionalTextbookLesson";
import {
  textbookUnitNumbers,
  type TextbookUnitNumber,
  type AvailableGrade12Unit,
} from "@/data/grade12/textbookUnits";
import { TextbookUnitLesson } from "@/components/grade12/TextbookUnitLesson";
import { SayaOwlHome } from "@/components/SayaOwlHome";
import { Grade11RequireSignIn } from "@/components/grade11/Grade11RequireSignIn";
import { grade12TutorContext } from "@/lib/grade12TutorContext";
import { Fragment, useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, BookOpen, ChevronDown, Sparkles, ChevronRight, FileText, Languages, PenLine } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { GradeSwitcher } from "@/components/grade11/GradeSwitcher";
import { Unit1Lesson } from "@/components/grade12/Unit1Lesson";
import { Unit1ListeningSpeaking } from "@/components/grade12/Unit1ListeningSpeaking";
import {
  grade12Reviews,
  grade12SkillTopics,
  grade12Skills,
  grade12Units,
  type Grade12Skill,
} from "@/data/grade12/syllabus";
import { unit1Sections } from "@/data/grade12/unit1";

export const Route = createFileRoute("/grade-12/")({
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    skill?: Grade12Skill;
    unit?: TextbookUnitNumber;
    review?: SupplementNumber;
    poem?: SupplementNumber;
  } => ({
    review: supplementNumbers.find(
      (number) => number === search.review || String(number) === search.review,
    ),
    poem: supplementNumbers.find(
      (number) => number === search.poem || String(number) === search.poem,
    ),
    unit: textbookUnitNumbers.find(
      (value) => value === search.unit || String(value) === search.unit,
    ),
    skill:
      grade12Skills.find((skill) => skill === search.skill) ??
      (search.skill === "listening-speaking" ? "listening" : undefined),
  }),
  head: () => ({ meta: [{ title: "Grade 12 English | Sayar Owl Academy" }] }),
  component: Grade12Home,
});

const skillGroups = [
  {
    title: "Receptive Skills",
    skills: [
      {
        id: "listening",
        title: "Listening",
      },
      { id: "reading", title: "Reading" },
    ],
  },
  {
    title: "Productive Skills",
    skills: [
      { id: "speaking", title: "Speaking" },
      { id: "writing", title: "Writing" },
    ],
  },
  {
    title: "Knowledge about Language",
    skills: [
      {
        id: "vocabulary",
        title: "Vocabulary",
      },
      { id: "grammar", title: "Grammar" },
    ],
  },
] as const;

function UnitSkillCards({ unit }: { unit: number }) {
  const topics = grade12SkillTopics[unit];
  const lessonUnit = textbookUnitNumbers.find((number) => number === unit);
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {skillGroups.map(({ title, skills }) => (
        <section key={title} className="space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-widest text-primary">{title}</h2>
          <div className="grid gap-2">
            {skills.map(({ id, title: skillTitle }) => {
              const content = (
                <>
                  <SectionIcon grade={12} unit={unit} skill={id} />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-sm font-semibold">
                      {skillTitle}
                    </span>
                    <span className="block text-sm text-muted-foreground">{topics[id]}</span>
                  </span>
                </>
              );
              const card = `flex items-start gap-3 rounded-xl border p-3 border-primary/40 bg-primary/5`;
              return unit === 1 || lessonUnit ? (
                <Link
                  key={id}
                  to="/grade-12"
                  search={{
                    skill: id,
                    unit: lessonUnit,
                  }}
                  className={`${card} transition hover:border-primary hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary`}
                >
                  {content}
                </Link>
              ) : (
                <div key={id} className={card}>
                  {content}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function SkillLinks({ current, unit }: { current: Grade12Skill; unit: AvailableGrade12Unit }) {
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    const rail = nav.current;
    const active = rail?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!rail || !active) return;
    const start = active.offsetLeft;
    const end = start + active.offsetWidth;
    if (start < rail.scrollLeft) rail.scrollLeft = start;
    if (end > rail.scrollLeft + rail.clientWidth) rail.scrollLeft = end - rail.clientWidth;
  }, [current]);

  return (
    <nav
      ref={nav}
      aria-label={`Unit ${unit} skills`}
      className="relative flex gap-1 overflow-x-auto pb-1"
    >
      {grade12Skills.map((skill) => (
        <Link
          to="/grade-12"
          search={{ skill, unit: unit !== 1 ? unit : undefined }}
          key={skill}
          activeOptions={{ exact: true, explicitUndefined: true }}
          aria-current={skill === current ? "page" : undefined}
          className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium capitalize focus-visible:outline-2 focus-visible:-outline-offset-2 ${skill === current ? "bg-primary text-primary-foreground" : "border-transparent text-muted-foreground hover:bg-accent hover:text-foreground"}`}
        >
          <SectionIcon grade={12} unit={unit} skill={skill} />
          {skill}
        </Link>
      ))}
    </nav>
  );
}

const supplementCard =
  "flex min-h-11 items-center gap-2 rounded-xl border border-accent/60 bg-accent/15 px-3 py-2 text-sm font-semibold hover:border-primary/60 hover:bg-accent/25 focus-visible:outline-2 focus-visible:outline-primary";

function Curriculum({ unit }: { unit: AvailableGrade12Unit }) {
  const [open, setOpen] = useState<number | null>(unit);
  return (
    <div className="space-y-3">
      {grade12Units.map(({ number, title, page }) => {
        const supplement = supplementNumbers.find((value) => value * 3 === number);
        const review = supplement ? grade12Reviews[supplement - 1] : null;
        return (
          <Fragment key={number}>
            <section
              className={`overflow-hidden rounded-2xl border bg-card ${open === number ? "border-primary/40 shadow-sm" : "border-border"}`}
            >
              <button
                type="button"
                aria-expanded={open === number}
                aria-controls={`grade12-unit-${number}`}
                onClick={() => setOpen(open === number ? null : number)}
                className="flex w-full items-center gap-4 px-5 py-4 text-left hover:bg-primary/5"
              >
                <span
                  className={`flex size-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${open === number ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary"}`}
                >
                  {number}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                    Unit {number}
                  </span>
                  <span className="block font-semibold">{title}</span>
                </span>
                <UnitCompletionRing grade={12} unit={number} />
                <ChevronDown
                  aria-hidden="true"
                  className={`size-5 shrink-0 text-muted-foreground ${open === number ? "rotate-180" : ""}`}
                />
              </button>
              <div
                id={`grade12-unit-${number}`}
                hidden={open !== number}
                className="space-y-3 border-t px-5 py-4"
              >
                {open === number && (
                  <>
                    {number !== 1 && !textbookUnitNumbers.some((value) => value === number) && (
                      <p className="text-sm text-muted-foreground">
                        Textbook page {page} · <span lang="my">သင်ခန်းစာ မထည့်ရသေးပါ။</span>
                      </p>
                    )}
                    <StartClassCard grade={12} unit={number} compact />
                    <UnitSkillCards unit={number} />
                  </>
                )}
              </div>
            </section>
            {supplement && review && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Link to="/grade-12" search={{ review: supplement }} className={supplementCard}>
                  <Sparkles aria-hidden="true" className="size-4 shrink-0" />
                  <span>Review {supplement}</span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                    p. {review.reviewPage}
                  </span>
                </Link>
                <Link to="/grade-12" search={{ poem: supplement }} className={supplementCard}>
                  <BookOpen aria-hidden="true" className="size-4 shrink-0" />
                  <span>
                    Poem {supplement} · {review.poem}
                  </span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                    p. {review.poemPage}
                  </span>
                </Link>
              </div>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}

function Grade12Home() {
  const { skill, unit: selectedUnit, review, poem } = Route.useSearch();
  const supplement = poem ?? review;
  const metadata = supplement ? grade12Reviews[supplement - 1] : undefined;
  const title = supplement && (poem ? `Poem ${poem} · ${metadata?.poem}` : `Review ${review}`);
  const returnUnit = textbookUnitNumbers.find((number) => number === (supplement ?? 0) * 3);
  const isLesson = Boolean(skill || supplement);
  const unit = selectedUnit ?? 1;
  const [dashboardTab,setDashboardTab]=useState<"lessons"|"practice"|"resources">("lessons");
  const [lessonCategory,setLessonCategory]=useState<"units"|"grammar"|"vocabulary"|"speaking"|"writing"|"poems"|"reviews"|null>(selectedUnit? "units":null);
  const section = unit1Sections.find((item) => item.id === skill);
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader compact={isLesson} />
      <main
        className={`mx-auto ${isLesson ? "max-w-[96rem] space-y-2 px-3 pt-2 pb-4 sm:px-4" : "max-w-5xl space-y-5 px-4 py-8"}`}
      >
        {supplement && metadata ? (
          <>
            <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Link
                to="/grade-12"
                search={{ unit: returnUnit }}
                aria-label="Grade 12 Units"
                className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-1.5 text-sm font-semibold text-primary hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary"
              >
                <ArrowLeft aria-hidden="true" className="size-4" /> Units
              </Link>
              <h1 className="text-base font-bold leading-snug sm:text-lg">{title}</h1>
              <span className="text-xs text-muted-foreground">
                Textbook p. {poem ? metadata.poemPage : metadata.reviewPage}
              </span>
              <Link
                to="/grade-12"
                search={poem ? { review: supplement } : { poem: supplement }}
                className="rounded-md border px-2.5 py-1.5 text-sm font-medium text-primary hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary sm:ml-auto"
              >
                {poem ? `Review ${supplement}` : `Poem ${supplement} · ${metadata.poem}`}
              </Link>
            </header>
            <div data-saya-home-section>
              {poem ? (
                <TextbookPoem key={poem} number={poem} />
              ) : (
                <TextbookReview key={supplement} number={supplement} />
              )}
            </div>
          </>
        ) : skill ? (
          <>
            <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Link
                to="/grade-12"
                search={{ unit: selectedUnit }}
                aria-label="Grade 12 Units"
                className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-sm font-semibold text-primary hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary"
              >
                <ArrowLeft aria-hidden="true" className="size-4" /> Grade 12 Units
              </Link>
              <div className="ml-auto flex shrink-0 items-center">
                <UnitCompletionRing grade={12} unit={unit} />
              </div>
            </header>
            <StartClassCard grade={12} unit={unit} compact />
            <SkillLinks current={skill} unit={unit} />
            <div data-saya-home-section>
              <LessonSection
                grade={12}
                unit={unit}
                skill={skill}
                title={grade12Units[unit - 1].title}
              >
                {isAdditionalUnit(unit) ? (
                  <AdditionalTextbookLesson key={`${unit}:${skill}`} unit={unit} skill={skill} />
                ) : unit !== 1 ? (
                  <TextbookUnitLesson key={`${unit}:${skill}`} unit={unit} skill={skill} />
                ) : skill === "listening" || skill === "speaking" ? (
                  <Unit1ListeningSpeaking key={skill} skill={skill} />
                ) : (
                  section && (
                    <article
                      className={
                        skill === "reading"
                          ? undefined
                          : "space-y-3 rounded-xl border bg-card p-3 sm:p-4"
                      }
                    >
                      {skill !== "reading" && <h2 className="font-semibold">{section.topic}</h2>}
                      <Unit1Lesson section={section} key={section.id} />
                    </article>
                  )
                )}
              </LessonSection>
            </div>
          </>
        ) : (
          <>
            <GradeSwitcher current={12} />
            <header className="rounded-2xl bg-primary px-5 py-6 text-primary-foreground sm:px-7">
              <p className="text-xs font-medium opacity-80">SAYAR OWL ACADEMY</p>
              <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Grade 12 English</h1>
              <p className="mt-2 text-sm opacity-90" lang="my">သင်ခန်းစာများ လေ့လာပြီး မေးခွန်းဟောင်းများ လေ့ကျင့်ပါ။</p>
            </header>
            <nav aria-label="Grade 12 learning areas" className="grid grid-cols-3 gap-1 rounded-xl border bg-card p-1">
              {(["lessons","practice","resources"] as const).map(t=><button type="button" key={t} aria-pressed={dashboardTab===t} onClick={()=>{setDashboardTab(t);setLessonCategory(null);}} className={`min-h-11 rounded-lg text-sm font-semibold capitalize ${dashboardTab===t?"bg-primary text-primary-foreground":"hover:bg-muted"}`}>{t}</button>)}
            </nav>
            {dashboardTab==="lessons"&&<div data-saya-home-section className="space-y-3">
              {lessonCategory===null?<div className="grid gap-3 sm:grid-cols-2">{([{id:"units",title:"Textbook Units",desc:"Unit 1–12 · classroom & skills",Icon:BookOpen},{id:"grammar",title:"Grammar",desc:"Rules and exercises by unit",Icon:Languages},{id:"vocabulary",title:"Vocabulary",desc:"Words and exercises by unit",Icon:BookOpen},{id:"poems",title:"Poems",desc:"Four textbook poems",Icon:PenLine},{id:"speaking",title:"Speaking",desc:"Conversation exercises by unit",Icon:Languages},{id:"writing",title:"Writing",desc:"Writing lessons by unit",Icon:PenLine},{id:"reviews",title:"Textbook Reviews",desc:"Review 1–4",Icon:FileText}] as const).map(({id,title,desc,Icon})=><button key={id} type="button" onClick={()=>setLessonCategory(id)} className="flex min-h-20 items-center gap-3 rounded-xl border bg-card p-4 text-left hover:border-primary"><span className="grid size-11 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Icon className="size-5"/></span><span className="min-w-0 flex-1"><span className="block font-semibold">{title}</span><span className="block text-xs text-muted-foreground">{desc}</span></span><ChevronRight className="size-4 text-muted-foreground"/></button>)}</div>:<>
              <button type="button" onClick={()=>setLessonCategory(null)} className="flex items-center gap-2 text-sm font-medium text-primary"><ArrowLeft className="size-4"/> All lessons</button>
              {lessonCategory==="units"?<Curriculum key={unit} unit={unit}/>:lessonCategory==="poems"||lessonCategory==="reviews"?<div className="grid gap-2 sm:grid-cols-2">{supplementNumbers.map(n=><Link key={n} to="/grade-12" search={lessonCategory==="poems"?{poem:n}:{review:n}} className={supplementCard}>{lessonCategory==="poems"?grade12Reviews[n-1].poem:"Review "+n}<ChevronRight className="ml-auto size-4"/></Link>)}</div>:<div className="grid gap-2 sm:grid-cols-2">{grade12Units.map(u=><Link key={u.number} to="/grade-12" search={{skill:lessonCategory,unit:textbookUnitNumbers.find(n=>n===u.number)}} className="flex items-center gap-3 rounded-xl border bg-card p-4 hover:border-primary"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">{u.number}</span><span className="min-w-0 flex-1"><span className="block font-semibold">{u.title}</span><span className="block text-xs text-muted-foreground">{grade12SkillTopics[u.number][lessonCategory]}</span></span><ChevronRight className="size-4"/></Link>)}</div>}
              </>}
            </div>}
            {dashboardTab==="practice"&&<div className="space-y-3"><PastPaperCenter initiallyOpen/><Link to="/exam-builder" search={{grade:12}} className="flex items-center gap-3 rounded-xl border bg-card p-4 hover:border-primary"><Sparkles className="size-5 text-primary"/><span className="flex-1"><span className="block font-semibold">Exam Builder with Sayar Owl</span><span className="block text-xs text-muted-foreground">Create a custom practice examination</span></span><ChevronRight className="size-4"/></Link><AccountExamPapers grade={12}/></div>}
            {dashboardTab==="resources"&&<div className="grid gap-3 sm:grid-cols-2"><a href="/textbook/grade-12/unit-01-source.pdf" target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl border bg-card p-4"><BookOpen className="size-5 text-primary"/><span><span className="block font-semibold">Unit 1 textbook PDF</span><span className="block text-xs text-muted-foreground">Original source available in the library</span></span></a><button type="button" onClick={()=>{setDashboardTab("lessons");setLessonCategory("grammar");}} className="flex items-center gap-3 rounded-xl border bg-card p-4 text-left"><Languages className="size-5 text-primary"/><span><span className="block font-semibold">Grammar reference</span><span className="block text-xs text-muted-foreground">Browse existing grammar lessons</span></span></button></div>}
          </>
        )}
        <Grade11RequireSignIn>
          <SayaOwlHome
            key={title || `${unit}:${skill ?? "curriculum"}`}
            grade={12}
            lessonContext={title ? `Grade 12 English · ${title}` : grade12TutorContext(skill, unit)}
          />
        </Grade11RequireSignIn>
      </main>
    </div>
  );
}
