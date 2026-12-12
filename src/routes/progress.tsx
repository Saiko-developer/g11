import { OfflineTextbookDownload } from "@/components/OfflineTextbookDownload";
import { SavedGrammarLessons } from "@/components/SavedGrammarLessons";
import { SavedExamPapers } from "@/components/SavedExamPapers";
import { CompletionRing, LessonSkillLink } from "@/components/lesson/LessonCompletion";
import { lessonSkills, useLessonCompletions } from "@/lib/lessonCompletion";
import { UnitProgressSummary } from "@/components/classroom/UnitProgressSummary";
import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";
import { StudentProgress } from "@/components/StudentProgress";
import { useAuth } from "@/components/AuthGate";
import { TeacherRequestCard } from "@/components/TeacherRequest";

export const Route = createFileRoute("/progress")({
  head: () => ({
    meta: [
      { title: "My Progress | Sayar Owl Academy" },
      { name: "description", content: "See all your practice results and mock exam scores in one place." },
      { property: "og:title", content: "My Progress — Sayar Owl Academy" },
      { property: "og:description", content: "Your Grade 10 English practice and mock exam history." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProgressPage,
});

function ProgressPage() {
  const { session } = useAuth();
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-4xl px-4 py-6">
        <h1 className="mb-1 text-2xl font-bold">My Progress</h1>
        <p className="mb-4 text-sm text-muted-foreground">{session?.user.email}</p>
        <Link to="/classrooms" className="mb-6 inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-muted">
          🏫 Classrooms — အတန်းဖွင့်ရန် / Class Code ဖြင့် ဝင်ရန်
        </Link>
        {session && <SavedExamPapers key={session.user.id} userId={session.user.id} />}
        <OfflineTextbookDownload />
        {session && <SavedGrammarLessons key={session.user.id} userId={session.user.id} />}
        {session && <LessonProgressSummary />}
        {session && <UnitProgressSummary key={session.user.id} userId={session.user.id} />}
        {session && <TeacherRequestCard userId={session.user.id} />}
        {session ? <StudentProgress key={session.user.id} userId={session.user.id} showSavedPaperLinks /> : <p>Sign in first.</p>}
      </main>
    </div>
  );
}

function LessonProgressSummary() {
  const { rows } = useLessonCompletions();
  const grades = [10, 11, 12] as const;
  const units = grades.flatMap((grade) =>
    Array.from({ length: 12 }, (_, index) => index + 1).flatMap((unit) => {
      const finished = rows.filter((row) => row.grade === grade && row.unit === unit);
      return finished.length ? [{ grade, unit, finished }] : [];
    }),
  );
  if (!units.length) return null;
  return (
    <section className="mb-5 rounded-xl border p-4">
      <h2 className="font-bold">Textbook progress</h2>
      <ul className="mt-3 space-y-2">
        {units.map(({ grade, unit, finished }) => (
          <li key={`${grade}:${unit}`} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <LessonSkillLink grade={grade} unit={unit} skill={lessonSkills.find((skill) => !finished.some((row) => row.skill === skill))} className="font-medium hover:underline">
              Grade {grade} · Unit {unit}
            </LessonSkillLink>
            <CompletionRing count={finished.length} />
          </li>
        ))}
      </ul>
    </section>
  );
}
