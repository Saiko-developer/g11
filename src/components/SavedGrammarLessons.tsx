import { useState } from "react";
import { BookOpen, Languages } from "lucide-react";
import { AnswerTryBox, ToggleReveal } from "@/components/lesson/ExerciseKit";
import { Button } from "@/components/ui/button";
import { PracticeProgressProvider } from "@/lib/practiceProgress";

import { useLearningRecords } from "@/lib/use-learning";
import { grammarItems, type SavedGrammar } from "@/lib/saved-grammar";

export function SavedGrammarLessons({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const { records } = useLearningRecords<SavedGrammar>(userId, "grammar");
  const [selected, setSelected] = useState<string | null>(null);
  const lessons = records
    .map(({ id, data }) => ({ ...data, key: id, items: grammarItems(data.items) }))
    .filter((lesson) => lesson.items.length && typeof lesson.title === "string")
    .sort((a, b) => a.title.localeCompare(b.title));
  const lesson = lessons.find((x) => x.key === selected);
  return (
    <section className="my-4 rounded-2xl border bg-card p-4 space-y-3">
      <Button
        variant="ghost"
        className="w-full justify-start gap-2"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <BookOpen className="size-4" />
        My AI Grammar Lessons ({lessons.length})
      </Button>
      {open && (
        <>
          <p className="text-sm text-muted-foreground">
            Reopen previously generated grammar practice on any device after synchronization.
          </p>
          {lesson ? (
            <>
              <Button variant="outline" size="sm" onClick={() => setSelected(null)}>
                Back to saved lessons
              </Button>
              <h3 className="font-semibold">{lesson.title}</h3>
              <p className="text-sm">{lesson.instructions}</p>
              <PracticeProgressProvider
                grade={lesson.grade ?? 10}
                scope={lesson.key}
                unit={Number(/Unit\s+(\d+)/i.exec(lesson.title)?.[1] ?? 1)}
                skill="grammar"
              >
                <ol className="space-y-3">
                  {lesson.items.map((q, i) => (
                    <li key={i} className="rounded-xl border p-3">
                      <p className="font-medium">
                        {i + 1}. {q.text}
                      </p>
                      {q.translation && (
                        <ToggleReveal label="Translate Question" icon={Languages}>
                          {q.translation}
                        </ToggleReveal>
                      )}
                      <AnswerTryBox
                        correct={q.answer}
                        question={q.text}
                        instructions={lesson.instructions}
                      />
                    </li>
                  ))}
                </ol>
              </PracticeProgressProvider>
            </>
          ) : lessons.length ? (
            lessons.map((l) => (
              <Button
                key={l.key}
                variant="outline"
                className="w-full justify-between h-auto whitespace-normal text-left"
                onClick={() => setSelected(l.key)}
              >
                {l.title}
                <span className="text-xs ml-2">{l.items.length} questions</span>
              </Button>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">
              No generated grammar practice saved on this device yet.
            </p>
          )}
        </>
      )}
    </section>
  );
}
