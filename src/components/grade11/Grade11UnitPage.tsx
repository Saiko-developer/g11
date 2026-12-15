import {
  SectionIcon,
  LessonSection,
  UnitCompletionRing,
} from "@/components/lesson/LessonCompletion";
import { StartClassCard } from "@/components/classroom/StartClassCard";
import { Link } from "@tanstack/react-router";
import { StudentDetailWorkspace } from "@/components/StudentDetailWorkspace";
import { Grade11PopupTutor } from "./Grade11PopupTutor";
import { Grade11TextLesson } from "./Grade11TextLesson";
import { GRADE11_SKILLS } from "@/lib/grade11Navigation";
import type { G11SkillKind } from "@/data/grade11/syllabus";

/** A single shell for old unit links and directly shareable skill URLs. */
export function Grade11UnitPage({
  title,
  mmTitle,
  unitNumber,
  skill = "reading",
}: {
  title: string;
  mmTitle: string;
  unitNumber: number;
  skill?: G11SkillKind;
}) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <StudentDetailWorkspace grade={11} tab="learn" popup={false}><main className="min-w-0 space-y-3">
        <Link to="/grade-11" className="text-sm text-primary">
          ← Grade 11 Units
        </Link>
        <StartClassCard grade={11} unit={unitNumber} />
        <p className="mt-3 text-sm font-semibold text-primary">Unit {unitNumber}</p>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-bold sm:text-3xl">{title}</h1>
          <UnitCompletionRing grade={11} unit={unitNumber} />
        </div>
        <p className="text-muted-foreground">{mmTitle}</p>
        <nav aria-label={`Unit ${unitNumber} skills`} className="mt-2 flex gap-1.5 overflow-x-auto pb-1 sm:mt-5 sm:flex-wrap">
          {GRADE11_SKILLS.map(({ kind, label }) => (
            <Link
              key={kind}
              to="/grade-11/$unit/$skill"
              params={{ unit: String(unitNumber), skill: kind }}
              aria-current={kind === skill ? "page" : undefined}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-1.5 text-xs sm:px-3 sm:text-sm ${kind === skill ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted"}`}
            >
              <SectionIcon grade={11} unit={unitNumber} skill={kind} />
              {label}
            </Link>
          ))}
        </nav>
        {unitNumber === 1 && skill === "reading" && (
          <a
            href="/classroom/11"
            className="mt-4 inline-flex rounded-lg border border-primary px-4 py-2 text-sm font-semibold text-primary"
          >
            🦉 Unit 1 Reading Classroom — စာကြောင်းချင်း သင်မယ်
          </a>
        )}
        <div data-saya-home-section>
          <LessonSection grade={11} unit={unitNumber} skill={skill} title={title}>
            <Grade11TextLesson key={`${unitNumber}:${skill}`} unit={unitNumber} kind={skill} />
          </LessonSection>
        </div>
        <Grade11PopupTutor key={`ai:${unitNumber}:${skill}`} unit={unitNumber} kind={skill} />
      </main></StudentDetailWorkspace>
    </div>
  );
}
