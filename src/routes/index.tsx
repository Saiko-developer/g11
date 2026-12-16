import { StudentPracticeHub } from "@/components/StudentPracticeHub";
import { StudentLearningLayout, StudyPanel, type StudyTab } from "@/components/PersonalStudy";
import { ExamCenter } from "@/components/grade12/ExamCenter";
import { createFileRoute, Link, useNavigate, useRouterState } from "@tanstack/react-router";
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
 const navigateWorkspace=useNavigate();
 const hash=useRouterState({select:s=>s.location.hash});
 useEffect(()=>{const requested=hash.replace(/^#/,"");if(requested==="roadmap")setStudyTab("study");else if(requested==="lessons"||requested==="learn")setStudyTab("learn");else if(requested==="study"||requested==="practice"||requested==="exam")setStudyTab(requested);},[hash]);
 return <main id="lessons" className="min-h-screen bg-background text-foreground"><StudentLearningLayout grade={10} tab={studyTab} studyFrom={hash.replace(/^#/,"")==="roadmap"?"roadmap":undefined} onChange={(next,from)=>{setStudyTab(next);if(from||hash.replace(/^#/,"")==="roadmap")void navigateWorkspace({hash:from==="roadmap"?"roadmap":next,replace:true,resetScroll:false});}}><div className="min-w-0 space-y-3">
      {studyTab==="study"&&<StudyPanel grade={10} onLearn={()=>setStudyTab("learn")} onPractice={()=>setStudyTab("practice")} onExam={()=>setStudyTab("exam")}/>}
      {studyTab==="learn"&&<CurriculumExplorer showExams={false}/>}
      {studyTab==="practice"&&<StudentPracticeHub grade={10}/>}
      {studyTab==="exam"&&<ExamCenter grade={10}/>}
</div></StudentLearningLayout></main>;
}
