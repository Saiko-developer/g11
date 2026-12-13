import { useAuth } from "@/components/AuthGate";
import { useLearningRecords } from "@/lib/use-learning";
import { getReadingLesson } from "@/lib/classroom/lessons";
import { lessonClipCount } from "@/lib/classroom/types";

export function ClassroomProgressSummary({ userId }: { userId: string }) {
  const { account } = useAuth();
  const owner = account?.id === userId ? userId : undefined;
  const { records } = useLearningRecords<{ completed: number[] }>(owner, "classroom");
  const rows = [10, 11].flatMap((grade) => {
    const lesson = getReadingLesson(grade);
    if (!lesson) return [];
    const row = records.find(({ id }) => id === JSON.stringify([lesson.id, lesson.version]));
    return row ? [{ grade, done: row.data.completed.length, total: lessonClipCount(lesson) }] : [];
  });
  if (!owner || !rows.length) return null;
  return (
    <section>
      <h3 className="mb-2 font-semibold">Reading Classroom</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {rows.map((row) => (
          <a
            key={row.grade}
            href={`/classroom/${row.grade}`}
            className="rounded-lg border border-border p-3 text-sm"
          >
            <b>Grade {row.grade} · Unit 1 Reading</b>
            <p className="mt-1 text-muted-foreground">
              {row.done} / {row.total} steps · မူလနေရာမှ ပြန်ဆက်ရန် →
            </p>
          </a>
        ))}
      </div>
    </section>
  );
}
