import { useAuth } from "@/components/AuthGate";
import { getMethodLesson } from "@/lib/classroom/method-lessons";
import { MethodClassroom, ClassroomLessonChooser } from "@/components/classroom/MethodClassroom";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { textbookUnitNumbers } from "@/data/grade12/textbookUnits";
import { StudentDetailWorkspace } from "@/components/StudentDetailWorkspace";
import { TeacherClipClassroom } from "@/components/classroom/TeacherClipClassroom";
import { UnitClassroom } from "@/components/classroom/UnitClassroom";
import { isUnitSkill } from "@/lib/classroom/unit-course";
export const Route = createFileRoute("/class")({
  validateSearch: (search: Record<string, unknown>) => ({
    grade: (Number(search.grade) === 12 ? 12 : Number(search.grade) === 11 ? 11 : 10) as
      10 | 11 | 12,
    unit:
      Number.isInteger(Number(search.unit)) && Number(search.unit) >= 1 && Number(search.unit) <= 12
        ? Number(search.unit)
        : 1,
    skill: isUnitSkill(search.skill) ? search.skill : undefined,
    ...((search.course === true || search.course === "true") && { course: true as const }),
    ...(typeof search.studyTask==="string"&&search.studyTask.length<=200&&{studyTask:search.studyTask}),
    ...((search.studyFrom==="today"||search.studyFrom==="roadmap")&&{studyFrom:search.studyFrom as "today"|"roadmap"}),
    ...((search.studyViaTextbook===true||search.studyViaTextbook==="true")&&{studyViaTextbook:true as const}),
    ...((search.start === true || search.start === "true" || search.start === "1")&&{start:true as const}),
  }),
  head: () => ({ meta: [
    { title: "Saya Owl Unit Classroom — Sayar Owl Academy" },
    { name: "description", content: "Study English lessons with Saya Owl's reviewed whiteboard notes and teacher narration." },
    { property: "og:title", content: "Saya Owl Unit Classroom — Sayar Owl Academy" },
    { property: "og:description", content: "Study English lessons with Saya Owl's reviewed whiteboard notes and teacher narration." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: ClassPage,
});
function ClassPage() {
  const { start, grade, unit, skill, course, studyTask, studyFrom, studyViaTextbook: viaTextbook } = Route.useSearch(); const studyViaTextbook = viaTextbook === true;
  const { account } = useAuth();
  const method = getMethodLesson(grade, unit, skill ?? "");
  return (
    <div className="min-h-screen bg-background text-foreground">
      <StudentDetailWorkspace grade={grade} tab="learn" popup={false}><main className="min-w-0 space-y-3">
        {grade===12&&<div className="py-3"><Link to="/grade-12" search={studyFrom?(studyViaTextbook?{area:"lessons",unit:textbookUnitNumbers.find(n=>n===unit),skill,studyTask,studyFrom}:{area:"study",studyTask,studyFrom}):{area:"lessons",unit:textbookUnitNumbers.find(n=>n===unit),skill}} className="inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 text-sm font-semibold text-primary"><ArrowLeft aria-hidden="true" className="size-4"/>{studyViaTextbook?"Back to Textbook":studyTask?"Back to Learning Session":studyFrom?"Back to Roadmap":"Back to Textbook"}</Link></div>}
        {grade !== 12 && !skill && !(grade === 10 && unit === 1) && (
          <ClassroomLessonChooser key={`${grade}:${unit}`} grade={grade} unit={unit} />
        )}
        {grade === 12 && (unit > 1 || !course) ? (
          <TeacherClipClassroom
            key={`${unit}:${skill ?? "reading"}`}
            unit={unit}
            skill={skill}
            autoStart={start === true}
          />
        ) : method && !(grade === 10 && unit === 1) ? (
          <MethodClassroom
            key={`${method.id}:${account?.id ?? "guest"}`}
            lesson={method}
            userId={account?.id}
            autoStart={start === true}
          />
        ) : (
          <UnitClassroom
            key={`${grade}:${unit}`}
            grade={grade}
            unit={unit}
            skill={skill}
            autoStart={start === true}
          />
        )}
      </main></StudentDetailWorkspace>
    </div>
  );
}
