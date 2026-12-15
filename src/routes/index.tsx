import { StudentPracticeHub } from "@/components/StudentPracticeHub";
import { StudentLearningLayout, StudyPanel, type StudyTab } from "@/components/PersonalStudy";
import { AccountExamPapers } from "@/components/SavedExamPapers";
import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CurriculumExplorer } from "@/components/CurriculumExplorer";
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Sayar Owl Academy — Modern English Learning for Grade 10 Myanmar" },
      {
        name: "description",
        content:
          "A modern learning platform with Sayar Owl, your patient AI English tutor. Grammar lessons, sentence breakdowns, and Myanmar translations built for Grade 10 students.",
      },
      { property: "og:title", content: "Sayar Owl Academy — English Learning Platform" },
      {
        property: "og:description",
        content:
          "Learn English with Sayar Owl — patient, simple explanations with Myanmar translation context.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

function Landing() {
 const [studyTab,setStudyTab]=useState<StudyTab>("study");
 const hash=useRouterState({select:s=>s.location.hash});
 useEffect(()=>{const requested=hash.replace(/^#/,"");if(requested==="lessons"||requested==="learn")setStudyTab("learn");else if(requested==="study"||requested==="practice"||requested==="exam")setStudyTab(requested);},[hash]);
 return <main id="lessons" className="min-h-screen bg-background text-foreground"><StudentLearningLayout grade={10} tab={studyTab} onChange={setStudyTab}><div className="min-w-0 space-y-3">
      {studyTab==="study"&&<StudyPanel grade={10} onLearn={()=>setStudyTab("learn")} onPractice={()=>setStudyTab("practice")} onExam={()=>setStudyTab("exam")}/>}
      {studyTab==="learn"&&<CurriculumExplorer showExams={false}/>}
      {studyTab==="practice"&&<StudentPracticeHub grade={10} exam={<section className="space-y-3"><Link to="/exam-builder" search={{grade:10}} className="block rounded-xl border bg-card p-4 font-semibold text-primary">Generate exam practice</Link><AccountExamPapers grade={10}/><p className="text-sm text-muted-foreground">Published past-paper practice is currently available for Grade 12 only.</p></section>}/>}
      {studyTab==="exam"&&<section className="space-y-3"><Link to="/exam-builder" search={{grade:10}} className="block rounded-xl border bg-card p-4 font-semibold text-primary">Exam Builder with Sayar Owl</Link><AccountExamPapers grade={10}/></section>}
</div></StudentLearningLayout></main>;
}
