import { StudyNavigation, StudyPanel, type StudyTab } from "@/components/PersonalStudy";
import { PastPaperCenter } from "@/components/grade12/PastPaperCenter";
import { Grade12RevisionPlan } from "@/components/grade12/RevisionPlan";
import { Grade12PracticeHub } from "@/components/grade12/Grade12PracticeHub";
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
import { Fragment, useState } from "react";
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
    area?: "units" | "lessons" | "practice" | "exam" | "revision" | "companion" | "study";
    practiceView?: "mistakes" | "old" | "topics";
    studyTask?: string;
    studyFrom?: "today" | "roadmap";
    agentCount?: number;
    agentUnit?: number;
    revisionMinutes?: 15|30|60;
    category?: Grade12Skill | "poems" | "reviews";
  } => ({
    studyTask: typeof search.studyTask==="string"&&search.studyTask.length<=200?search.studyTask:undefined,
    studyFrom: search.studyFrom==="today"||search.studyFrom==="roadmap"?search.studyFrom:undefined,
    agentCount: Number.isInteger(Number(search.agentCount))&&Number(search.agentCount)>=1&&Number(search.agentCount)<=20?Number(search.agentCount):undefined,
    agentUnit: Number.isInteger(Number(search.agentUnit))&&Number(search.agentUnit)>=1&&Number(search.agentUnit)<=12?Number(search.agentUnit):undefined,
    revisionMinutes: ([15,30,60] as const).find(n=>n===Number(search.revisionMinutes)),
    practiceView: (["mistakes","old","topics"] as const).find(v=>v===search.practiceView),
    area: (["units","lessons","practice","exam","revision","companion","study"] as const).find(a=>a===search.area),
    category: (["poems","reviews",...grade12Skills] as const).find(c=>c===search.category),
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

/** One shared skill card grid for the unit overview and the lesson detail. */
function UnitSkillCards({ unit, current }: { unit: number; current?: Grade12Skill }) {
  const topics = grade12SkillTopics[unit];
  const lessonUnit = textbookUnitNumbers.find(number=>number===unit);
  return <nav aria-label={`Unit ${unit} sections`} className={current?"flex gap-1.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-2 lg:grid-cols-3":"grid grid-cols-2 gap-2 lg:grid-cols-3"}>
    {grade12Skills.map(id=>{
      const content=<><SectionIcon grade={12} unit={unit} skill={id}/><span className="min-w-0 flex-1"><span className="block text-sm font-semibold capitalize">{id}</span><span className={current?"hidden text-xs text-muted-foreground sm:block":"block text-xs text-muted-foreground"}>{topics[id]}</span></span></>;
      const card=(current?"flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left sm:min-h-16 sm:gap-3 sm:p-3 ":"flex min-h-14 items-center gap-2 rounded-xl border p-2 text-left sm:min-h-16 sm:gap-3 sm:p-3 ")+(current===id?"border-primary bg-primary/10 ring-1 ring-primary":"border-border bg-card hover:border-primary/60");
      return unit===1||lessonUnit?<Link key={id} to="/grade-12" search={{skill:id,unit:lessonUnit,area:"units"}} aria-current={current===id?"page":undefined} className={card}>{content}</Link>:<div key={id} className={card}>{content}</div>;
    })}
  </nav>;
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
                <Link to="/grade-12" search={{ review: supplement, area:"units" }} className={supplementCard}>
                  <Sparkles aria-hidden="true" className="size-4 shrink-0" />
                  <span>Review {supplement}</span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                    p. {review.reviewPage}
                  </span>
                </Link>
                <Link to="/grade-12" search={{ poem: supplement, area:"units" }} className={supplementCard}>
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
  const navigate=Route.useNavigate();
  const selectTab=(tab:StudyTab)=>void navigate({search:{area:tab==="learn"?"lessons":tab},resetScroll:false});
  const { skill, unit: selectedUnit, review, poem, area, category, practiceView, agentCount, agentUnit, revisionMinutes, studyTask, studyFrom } = Route.useSearch();
  const supplement = poem ?? review;
  const metadata = supplement ? grade12Reviews[supplement - 1] : undefined;
  const title = supplement && (poem ? `Poem ${poem} · ${metadata?.poem}` : `Review ${review}`);
  const returnUnit = textbookUnitNumbers.find((number) => number === (supplement ?? 0) * 3);
  const unit = selectedUnit ?? 1;
  const dashboardTab=area==="companion"||area==="revision"?"study":area??(selectedUnit?"units":"study");
  const activeTab:StudyTab=dashboardTab==="units"||dashboardTab==="lessons"?"learn":dashboardTab;
  const lessonCategory=category;
  const focused=area==="lessons";
  const section = unit1Sections.find((item) => item.id === skill);
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader compact={Boolean(skill||supplement)} grade={12} />
      <main
        className="mx-auto max-w-5xl space-y-3 px-3 py-2 sm:space-y-4 sm:px-4 sm:py-8"
      >
        {supplement && metadata ? (
          <>
            <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Link
                to="/grade-12"
                search={focused?{area:"lessons",category:poem?"poems":"reviews"}:{area:"units",unit:returnUnit}}
                aria-label="Back to lessons"
                className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-1.5 text-sm font-semibold text-primary hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary"
              >
                <ArrowLeft aria-hidden="true" className="size-4" /> {focused?"Lessons":"All units"}
              </Link>
              <h1 className="text-base font-bold leading-snug sm:text-lg">{title}</h1>
              <span className="text-xs text-muted-foreground">
                Textbook p. {poem ? metadata.poemPage : metadata.reviewPage}
              </span>
              {!focused&&<Link
                to="/grade-12"
                search={poem ? { review: supplement,area:"units" } : { poem: supplement,area:"units" }}
                className="rounded-md border px-2.5 py-1.5 text-sm font-medium text-primary hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary sm:ml-auto"
              >
                {poem ? `Review ${supplement}` : `Poem ${supplement} · ${metadata.poem}`}
              </Link>}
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
                search={studyFrom?{area:"study",studyFrom,studyTask}:focused?{area:"lessons",category:skill}:{area:"units",unit:selectedUnit}}
                aria-label={studyFrom?"Back to My Study":"Grade 12 Units"}
                className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-sm font-semibold text-primary hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-primary"
              >
                <ArrowLeft aria-hidden="true" className="size-4" /> {studyFrom?(studyTask?"Back to Learning Session":"Back to Roadmap"):focused?`${skill.charAt(0).toUpperCase()+skill.slice(1)} lessons`:"All units"}
              </Link>
              <div className="ml-auto flex shrink-0 items-center">
                <UnitCompletionRing grade={12} unit={unit} />
              </div>
            </header>
            <section className="rounded-xl border bg-card p-2 sm:p-4 space-y-2 sm:space-y-3"><div className="flex items-center gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 font-bold text-primary sm:size-10">{unit}</span><div><p className="text-xs text-muted-foreground">Unit {unit} · <span className="capitalize">{skill}</span></p><h1 className="font-semibold">{grade12Units[unit-1].title}</h1></div></div>{!focused&&<><StartClassCard grade={12} unit={unit} compact/><UnitSkillCards unit={unit} current={skill}/></>}{focused&&<Link to="/class" search={{start:true,grade:12,unit,skill,studyTask,studyFrom,studyViaTextbook:studyFrom?true:undefined}} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Study {skill} with Saya Owl</Link>}</section>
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
            <StudyNavigation tab={activeTab} onChange={selectTab}/>
            <div className="min-h-[max(32rem,70svh)] min-w-0 [overflow-anchor:none]">
            {activeTab==="learn"&&<nav aria-label="Browse lessons" className="grid grid-cols-2 gap-1 rounded-xl border bg-card p-1">{([{id:"units",label:"By Unit"},{id:"lessons",label:"By Section"}] as const).map(t=><Link key={t.id} to="/grade-12" search={{area:t.id}} resetScroll={false} aria-current={dashboardTab===t.id?"page":undefined} className={"rounded-lg p-2 text-center text-sm font-semibold "+(dashboardTab===t.id?"bg-primary/10 text-primary":"hover:bg-muted")}>{t.label}</Link>)}</nav>}

            {dashboardTab==="units"&&<div data-saya-home-section><Curriculum key={unit} unit={unit}/></div>}
            {dashboardTab==="lessons"&&<div data-saya-home-section className="space-y-3">
              {!lessonCategory?<div className="grid gap-3 sm:grid-cols-2">{([{id:"reading",title:"Reading",desc:"Textbook reading lessons",Icon:BookOpen},{id:"listening",title:"Listening",desc:"Listening lessons by unit",Icon:BookOpen},{id:"grammar",title:"Grammar",desc:"Rules and exercises by unit",Icon:Languages},{id:"vocabulary",title:"Vocabulary",desc:"Words and exercises by unit",Icon:BookOpen},{id:"poems",title:"Poems",desc:"Four textbook poems",Icon:PenLine},{id:"speaking",title:"Speaking",desc:"Conversation exercises by unit",Icon:Languages},{id:"writing",title:"Writing",desc:"Writing lessons by unit",Icon:PenLine},{id:"reviews",title:"Textbook Reviews",desc:"Review 1–4",Icon:FileText}] as const).map(({id,title,desc,Icon})=><Link key={id} to="/grade-12" search={{area:"lessons",category:id}} resetScroll={false} className="flex min-h-20 items-center gap-3 rounded-xl border bg-card p-4 text-left hover:border-primary"><span className="grid size-11 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Icon className="size-5"/></span><span className="min-w-0 flex-1"><span className="block font-semibold">{title}</span><span className="block text-xs text-muted-foreground">{desc}</span></span><ChevronRight className="size-4 text-muted-foreground"/></Link>)}</div>:<>
              <Link to="/grade-12" search={{area:"lessons"}} resetScroll={false} className="flex items-center gap-2 text-sm font-medium text-primary"><ArrowLeft className="size-4"/> All lessons</Link>
              <h2 className="text-lg font-semibold capitalize">{lessonCategory==="reviews"?"Textbook reviews":lessonCategory}</h2>
              {lessonCategory==="poems"||lessonCategory==="reviews"?<div className="grid gap-2 sm:grid-cols-2">{supplementNumbers.map(n=><Link key={n} to="/grade-12" search={lessonCategory==="poems"?{area:"lessons",category:"poems",poem:n}:{area:"lessons",category:"reviews",review:n}} className={supplementCard}>{lessonCategory==="poems"?grade12Reviews[n-1].poem:"Review "+n}<ChevronRight className="ml-auto size-4"/></Link>)}</div>:<div className="grid gap-2 sm:grid-cols-2">{grade12Units.filter(u=>u.number===1||textbookUnitNumbers.some(n=>n===u.number)).map(u=><Link key={u.number} to="/grade-12" search={{area:"lessons",category:lessonCategory,skill:lessonCategory,unit:textbookUnitNumbers.find(n=>n===u.number)}} className="flex items-center gap-3 rounded-xl border bg-card p-4 hover:border-primary"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 font-bold text-primary">{u.number}</span><span className="min-w-0 flex-1"><span className="block text-xs text-muted-foreground">Unit {u.number}</span><span className="block font-semibold">{grade12SkillTopics[u.number][lessonCategory]}</span><span className="block text-xs text-muted-foreground">{u.title}</span></span><ChevronRight className="size-4"/></Link>)}</div>}
              </>}
            </div>}
            {dashboardTab==="practice"&&<Grade12PracticeHub key={JSON.stringify([practiceView,agentCount,agentUnit])} initialPage={practiceView} agentCount={agentCount} agentUnit={agentUnit}/>}
            {dashboardTab==="study"&&<StudyPanel key={JSON.stringify([studyFrom,studyTask])} grade={12} studyTask={studyTask} studyFrom={studyFrom} onLearn={()=>selectTab("learn")} onPractice={()=>selectTab("practice")} onExam={()=>selectTab("exam")} revision={<Grade12RevisionPlan key={revisionMinutes??0} requestedMinutes={revisionMinutes}/>}/>}
            {dashboardTab==="exam"&&<div className="space-y-3"><Link to="/exam-builder" search={{grade:12,origin:"grade12"}} className="flex items-center gap-3 rounded-xl border bg-card p-4 hover:border-primary"><Sparkles className="size-5 text-primary"/><span className="flex-1"><span className="block font-semibold">Exam Builder with Sayar Owl</span><span className="block text-xs text-muted-foreground">Create a custom practice examination</span></span><ChevronRight className="size-4"/></Link><PastPaperCenter/><AccountExamPapers grade={12} origin="grade12"/></div>}
            </div>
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
