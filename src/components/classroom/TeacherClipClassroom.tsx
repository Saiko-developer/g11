import { readLearning, saveLearning } from "@/lib/offline-learning";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthGate";
import { RequireSignIn } from "@/components/RequireSignIn";
import { SayaOwlAvatar } from "@/components/SayaOwlAvatar";
import { Button } from "@/components/ui/button";
import { grade12Skills, grade12Units, type Grade12Skill } from "@/data/grade12/syllabus";
import { skillLabels } from "@/lib/classroom/unit-course";
import { grade12BoardId, type Grade12BoardSupport } from "@/lib/classroom/grade12-board";
import { lessonClipCount, type ReadingLesson } from "@/lib/classroom/types";
import { UnitTeachingBlock } from "./UnitClassroom";
import { NativeChalkClassroom, supportsNativeChalk } from "./NativeChalkClassroom";

export function TeacherClipClassroom({
  unit,
  skill,
  autoStart,
}: {
  unit: number;
  skill?: Grade12Skill;
  autoStart: boolean;
}) {
  const { account } = useAuth();
  const [section, setSection] = useState<Grade12Skill>(skill ?? "reading");
  const [interactive, setInteractive] = useState(false);
  return (
    <section className="space-y-5 py-6">
      <header className="flex items-center gap-4">
        <SayaOwlAvatar state="ready" size={64} />
        <div>
          <p className="text-sm text-primary">Grade 12 · Unit {unit} · Saya Owl Teaching</p>
          <h1 className="text-2xl font-bold">{grade12Units[unit - 1]?.title}</h1>
          <a
            className="text-sm text-primary underline"
            href={`/grade-12?unit=${unit}&skill=${section}`}
          >
            Self-study / Exercises
          </a>
          {unit === 1 && (
            <a
              className="ml-4 text-sm text-primary underline"
              href={`/class?grade=12&unit=1&course=true&skill=${section}`}
            >
              Unit course and homework
            </a>
          )}
        </div>
      </header>
      <nav aria-label="Unit teaching sections" className="flex flex-wrap gap-2">
        {grade12Skills.map((item) => (
          <Button
            key={item}
            variant={section === item ? "default" : "outline"}
            aria-pressed={section === item}
            onClick={() => { setInteractive(false); setSection(item); }}
          >
            {skillLabels[item]}
          </Button>
        ))}
      </nav>
      {account && supportsNativeChalk(unit, section) && !interactive && (
        <Button variant="outline" onClick={()=>setInteractive(true)}>Interactive Saya Owl · Gemini Live</Button>
      )}
      {account ? (
        interactive && supportsNativeChalk(unit, section) ? (
          <NativeChalkClassroom key={`${account.id}:${unit}:${section}`} section={section} onExit={()=>setInteractive(false)} />
        ) : <ApprovedBoard
          key={`${account.id}:${unit}:${section}`}
          userId={account.id}
          unit={unit}
          section={section}
          autoStart={autoStart}
          onInteractive={supportsNativeChalk(unit,section)?()=>setInteractive(true):undefined}
        />
      ) : (
        <RequireSignIn>
          <span />
        </RequireSignIn>
      )}
    </section>
  );
}

type BoardState =
  { published: true; lesson: ReadingLesson; support: Grade12BoardSupport[] } | { published: false };
function ApprovedBoard({
  unit,
  section,
  userId,
  autoStart,
  onInteractive,
}: {
  unit: number;
  section: Grade12Skill;
  userId: string;
  autoStart: boolean;
  onInteractive?: () => void;
}) {
  const [state, setState] = useState<BoardState | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [done, setDone] = useState(false);
  const [replay, setReplay] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    const id = grade12BoardId(unit, section);
    if (!navigator.onLine) {
      void readLearning<BoardState>(userId, "classroom-board:" + id).then((cached) => {
        if (abort.signal.aborted) return;
        if (cached?.published) setState(cached);
        else setError(true);
      });
      return () => abort.abort();
    }
    void fetch(`/api/classroom?grade=12&lessonId=${id}`, {
      cache: "no-store",
      signal: abort.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const result: BoardState = await r.json();
        if (!abort.signal.aborted) {
          saveLearning(userId, "classroom-board:"+id, result);
          setState(result);
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) setError(true);
      });
    return () => abort.abort();
  }, [unit, section, attempt, userId]);

  if (error)
    return (
      <div role="alert">
        သင်ခန်းစာ ချိတ်ဆက်မရသေးပါ။{" "}
        <Button
          variant="outline"
          onClick={() => {
            setError(false);
            setAttempt((a) => a + 1);
          }}
        >
          ပြန်စမ်းမယ်
        </Button>
      </div>
    );
  if (!state) return <p role="status">သင်ခန်းစာ ပြင်ဆင်နေပါတယ်…</p>;
  if (!state.published)
    return (
      <p className="rounded-xl border bg-card p-5" role="status">
        ဒီအပိုင်းရဲ့ ဘုတ်မှတ်စုနဲ့ သင်ကြားအသံကို ဆရာ စစ်ဆေးပြင်ဆင်နေဆဲပါ။ Self-study ကို
        ဆက်လေ့လာနိုင်ပါတယ်။
      </p>
    );
  if (done)
    return (
      <div className="space-y-3 rounded-xl border p-5">
        <p>ဒီအပိုင်းရဲ့ သင်ကြားမှု ပြီးပါပြီ။</p>
        <a href={`/grade-12?unit=${unit}&skill=${section}`} className="mr-4 text-primary underline">
          စာအုပ်လေ့ကျင့်ခန်း ဖြေမယ်
        </a>
        <Button
          variant="outline"
          onClick={() => {
            setReplay(true);
            setDone(false);
          }}
        >
          အစက ပြန်နားထောင်မယ်
        </Button>
      </div>
    );
  return (
    <UnitTeachingBlock
      key={state.lesson.version}
      lesson={state.lesson}
      userId={userId}
      start={0}
      end={lessonClipCount(state.lesson)}
      autoStart={autoStart || replay}
      review={replay}
      boardSupport={state.support}
      originalRecording={section === "listening" ? `/audio/grade12/unit${unit}.mp3` : undefined}
      onDone={() => setDone(true)}
      onInteractive={onInteractive}
    />
  );
}
