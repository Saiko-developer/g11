import { StudentPracticeHub } from "@/components/StudentPracticeHub";
import { useEffect, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { StudentLearningLayout, StudyPanel, type StudyTab } from "@/components/PersonalStudy";
import { ExamCenter } from "@/components/grade12/ExamCenter";
import { StartClassCard } from "@/components/classroom/StartClassCard";
import { createFileRoute } from "@tanstack/react-router";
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
  const navigateWorkspace=useNavigate();
 const hash=useRouterState({select:s=>s.location.hash});
  useEffect(()=>{const requested=hash.replace(/^#/,"");if(requested==="roadmap")setStudyTab("study");else if(requested==="lessons"||requested==="learn")setStudyTab("learn");else if(requested==="study"||requested==="practice"||requested==="exam")setStudyTab(requested);},[hash]);
  return (
    <div className="min-h-screen bg-background text-foreground">
      <main>
        <div id="lessons" className="scroll-mt-20">
          <StudentLearningLayout grade={11} tab={studyTab} studyFrom={hash.replace(/^#/,"")==="roadmap"?"roadmap":undefined} onChange={(next,from)=>{setStudyTab(next);if(from||hash.replace(/^#/,"")==="roadmap")void navigateWorkspace({hash:from==="roadmap"?"roadmap":next,replace:true,resetScroll:false});}}><div className="min-w-0 [overflow-anchor:none]">
      {studyTab==="study"&&<StudyPanel grade={11} onLearn={()=>setStudyTab("learn")} onPractice={()=>setStudyTab("practice")} onExam={()=>setStudyTab("exam")}/>}
      {studyTab==="learn"&&<><StartClassCard grade={11}/><Grade11CurriculumExplorer showExams={false}/></>}
      {studyTab==="practice"&&<StudentPracticeHub grade={11}/>}
      {studyTab==="exam"&&<ExamCenter grade={11}/>}
      </div></StudentLearningLayout>
        </div>
      </main>
    </div>
  );
}
