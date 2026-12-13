import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { StudyNavigation, StudyPanel, type StudyTab } from "@/components/PersonalStudy";
import { AccountExamPapers } from "@/components/SavedExamPapers";
import { StartClassCard } from "@/components/classroom/StartClassCard";
import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";
import { GradeSwitcher } from "@/components/grade11/GradeSwitcher";
import { Grade11CurriculumExplorer } from "@/components/grade11/Grade11CurriculumExplorer";

export const Route = createFileRoute("/grade-11/")({
  head: () => ({
    meta: [
      { title: "Grade 11 English — Sayar Owl Academy" },
      { name: "description", content: "Grade 11 Myanmar new-syllabus English lessons: reading, vocabulary, grammar, speaking and writing with Sayar Owl." },
      { property: "og:title", content: "Grade 11 English — Sayar Owl Academy" },
      { property: "og:description", content: "Interactive Grade 11 English units with Myanmar explanations." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Grade11Home,
});

function Grade11Home() {
  const [studyTab,setStudyTab]=useState<StudyTab>("study");
  const hash=useRouterState({select:s=>s.location.hash});
  useEffect(()=>{if(hash==="lessons"||hash==="#lessons")setStudyTab("learn");},[hash]);
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <StartClassCard grade={11} />
      <main className="mx-auto max-w-5xl px-4 py-8">
        <GradeSwitcher current={11} />
        <h1 className="mt-4 text-3xl font-bold">Grade 11 English</h1>
        <p className="mt-1 text-muted-foreground">Syllabus Curriculum Explorer — သင်ရိုးသစ် Unit 1–12</p>
        <div id="lessons" className="mt-6 scroll-mt-20">
          <div className="space-y-3"><StudyNavigation tab={studyTab} onChange={setStudyTab}/><div className="min-h-[max(32rem,70svh)] min-w-0 [overflow-anchor:none]">
      {studyTab==="study"&&<StudyPanel grade={11} onLearn={()=>setStudyTab("learn")} onPractice={()=>setStudyTab("practice")} onExam={()=>setStudyTab("exam")}/>}
      {studyTab==="learn"&&<Grade11CurriculumExplorer showExams={false}/>}
      {studyTab==="practice"&&<section className="space-y-3"><h2 className="text-lg font-semibold">Practice</h2><p className="text-sm text-muted-foreground">Choose a unit and skill to open its existing textbook exercises.</p><div className="grid gap-2 sm:grid-cols-2">{Array.from({length:12},(_,i)=>i+1).map(n=><div key={n} className="rounded-xl border bg-card p-3 space-y-2"><h3 className="font-semibold">Unit {n}</h3><div className="grid grid-cols-2 gap-1">{(["reading","grammar","vocabulary","writing","listening","speaking"] as const).map(skill=><Link key={skill} to="/grade-11/$unit/$skill" params={{unit:String(n),skill}} className="rounded-md border p-2 text-sm capitalize hover:border-primary">{skill}</Link>)}</div></div>)}</div></section>}
      {studyTab==="exam"&&<section className="space-y-3"><Link to="/exam-builder" search={{grade:11}} className="block rounded-xl border bg-card p-4 font-semibold text-primary">Exam Builder with Sayar Owl</Link><AccountExamPapers grade={11}/></section>}
      </div></div>
        </div>
      </main>
    </div>
  );
}
