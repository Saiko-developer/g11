import { PracticeProgressProvider } from "@/lib/practiceProgress";
import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, Headphones, MessageSquare, PenLine, SpellCheck, Type } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  lessonSkills,
  useCompletedSkills,
  useLessonCompletions,
  type LessonGrade,
} from "@/lib/lessonCompletion";
import type { PracticeSkill } from "@/lib/practice";

const completeUnitClass =
  "border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100";
const buttonClass =
  "inline-flex min-h-10 items-center justify-center rounded-lg border border-current/30 px-3 py-2 text-sm font-semibold hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-2 dark:hover:bg-white/10";
const skillName = (skill: PracticeSkill) => skill.charAt(0).toUpperCase() + skill.slice(1);

export function CompletionRing({ count }: { count: number }) {
  const full = count === lessonSkills.length;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold tabular-nums ${full ? "text-amber-700 dark:text-amber-300" : count ? "text-teal-700 dark:text-teal-300" : "text-muted-foreground"}`}
      role="img"
      aria-label={`${count} of ${lessonSkills.length} sections complete`}
    >
      <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true" fill="none">
        <circle cx="12" cy="12" r="9" className="stroke-current opacity-25" strokeWidth="2.5" />
        {count > 0 && (
          <circle
            cx="12"
            cy="12"
            r="9"
            transform="rotate(-90 12 12)"
            pathLength="6"
            strokeDasharray={`${count} 6`}
            strokeLinecap="round"
            strokeWidth="2.5"
            className="stroke-current transition-[stroke-dasharray] duration-500 motion-reduce:transition-none"
          />
        )}
        {full && (
          <path
            d="m8.5 12 2.3 2.3 4.7-4.7"
            className="stroke-current"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>
      <span aria-hidden="true">
        {count} of {lessonSkills.length}
      </span>
    </span>
  );
}

export function UnitCompletionRing({ grade, unit }: { grade: LessonGrade; unit: number }) {
  const { ready } = useLessonCompletions();
  const completed = useCompletedSkills(grade, unit);
  return ready ? <CompletionRing count={completed.size} /> : null;
}

const icons = {
  reading: BookOpen,
  vocabulary: SpellCheck,
  grammar: Type,
  listening: Headphones,
  speaking: MessageSquare,
  writing: PenLine,
};

const segmentColors = [
  "#166534",
  "#15803d",
  "#2e9b43",
  "#6ba524",
  "#a1b91f",
  "#d1bd15",
  "#e2aa19",
  "#e98d20",
  "#e66a26",
  "#cf3c36",
] as const;

export function SectionIcon({
  grade,
  unit,
  skill,
}: {
  grade: LessonGrade;
  unit: number;
  skill: PracticeSkill;
}) {
  const { rows, activity } = useLessonCompletions();
  const complete = rows.some(
    (row) => row.grade === grade && row.unit === unit && row.skill === skill,
  );
  const progress = activity[`${grade}:${unit}:${skill}`];
  const filled = complete
    ? segmentColors.length
    : typeof progress === "number"
      ? Math.min(segmentColors.length - 1, Math.max(1, Math.floor(progress * segmentColors.length)))
      : progress
        ? 1
        : 0;
  const Icon = icons[skill];

  return (
    <span
      className="relative inline-flex size-7 shrink-0 items-center justify-center rounded-full"
      aria-hidden="true"
      data-section-stage={complete ? "complete" : progress ? "started" : "unstarted"}
    >
      <svg viewBox="0 0 28 28" className="absolute inset-0 size-full fill-none">
        {segmentColors.map((color, index) => (
          <circle
            key={color}
            cx="14"
            cy="14"
            r="12.25"
            pathLength="100"
            transform={`rotate(${index * 36 - 87} 14 14)`}
            strokeDasharray="8.3 91.7"
            strokeWidth="2.5"
            strokeLinecap="butt"
            data-filled={index < filled}
            stroke={index < filled ? color : undefined}
            className={
              index < filled
                ? "drop-shadow-[0_0_1px_rgba(22,101,52,0.25)]"
                : "stroke-muted-foreground/25"
            }
          />
        ))}
      </svg>
      <Icon className="size-3.5" />
    </span>
  );
}

export function LessonSkillLink({
  grade,
  unit,
  skill = "reading",
  className,
  children,
}: {
  grade: LessonGrade;
  unit: number;
  skill?: PracticeSkill;
  className?: string;
  children: ReactNode;
}) {
  if (grade === 10)
    return (
      <Link
        to="/practice/$unit/$skill"
        params={{ unit: String(unit), skill }}
        className={className}
      >
        {children}
      </Link>
    );
  if (grade === 11)
    return (
      <Link
        to="/grade-11/$unit/$skill"
        params={{ unit: String(unit), skill }}
        className={className}
      >
        {children}
      </Link>
    );
  return (
    <Link
      to="/grade-12"
      search={{
        unit: unit === 1 ? undefined : (unit as 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12),
        skill,
      }}
      className={className}
    >
      {children}
    </Link>
  );
}

const finishActivity = createContext<(() => void) | null>(null);

/** Use only with an existing count that accounts for the entire required section. */
export function useSectionActivityCompletion(finished: boolean) {
  const finish = useContext(finishActivity);
  const attempted = useRef(false);
  useEffect(() => {
    if (finished && finish && !attempted.current) {
      attempted.current = true;
      finish();
    }
  }, [finish, finished]);
}

const reportActivity = createContext<((value: number | true) => void) | null>(null);

export function useSectionActivity(answered: number, total?: number) {
  const report = useContext(reportActivity);
  useEffect(() => {
    if (answered > 0 && report)
      report(total && total > 0 ? Math.min(answered / total, 0.99) : true);
  }, [answered, total, report]);
}

type LessonSectionProps = {
  grade: LessonGrade;
  unit: number;
  skill: PracticeSkill;
  title: string;
  children: ReactNode;
};

export function LessonSection(props: LessonSectionProps) {
  const { userId } = useLessonCompletions();
  return (
    <LessonSectionState key={`${userId}:${props.grade}:${props.unit}:${props.skill}`} {...props} />
  );
}

function LessonSectionState({ grade, unit, skill, title, children }: LessonSectionProps) {
  const { userId, ready, loadError, reload, save, recordActivity } = useLessonCompletions();
  const completed = useCompletedSkills(grade, unit);
  const done = completed.has(skill);
  const unitDone = completed.size === lessonSkills.length;
  const next = lessonSkills.find((item) => !completed.has(item));
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const inFlight = useRef(false);
  const canSave = Boolean(
    userId && ready && !done && unit >= 1 && unit <= 12 && Number.isInteger(unit),
  );

  const report = useCallback(
    (value: number | true) => recordActivity(grade, unit, skill, value),
    [grade, unit, skill, recordActivity],
  );
  useEffect(() => {
    if (userId && !done) report(true);
  }, [userId, done, report]);

  async function finish() {
    if (!canSave || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setFailed(false);
    try {
      const inserted = await save(grade, unit, skill);
      if (inserted.length) setCelebrate(true);
    } catch {
      setFailed(true);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <finishActivity.Provider value={canSave ? () => void finish() : null}>
      <reportActivity.Provider value={userId && !done ? report : null}>
        <PracticeProgressProvider grade={grade} unit={unit} skill={skill}>{children}</PracticeProgressProvider>
      </reportActivity.Provider>
      {loadError && (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
          <p role="alert">Couldn’t load your lesson progress.</p>
          <Button size="sm" variant="outline" onClick={reload}>
            Retry
          </Button>
        </div>
      )}
      {canSave && (
        <div className="mt-4 space-y-2">
          <Button type="button" variant="outline" onClick={() => void finish()} disabled={saving}>
            {saving ? "Saving…" : failed ? "Retry saving completion" : "Mark as complete"}
          </Button>
          {failed && (
            <p role="alert" className="text-sm text-destructive">
              Couldn’t save your progress. Try again.
            </p>
          )}
        </div>
      )}
      {done && (
        <section
          className={`relative mt-5 flex flex-wrap items-center gap-3 rounded-2xl border p-4 ${unitDone ? completeUnitClass : "border-border bg-card"} ${celebrate ? "lesson-completion-enter" : ""}`}
        >
          {unitDone ? (
            <img
              src="/lesson-owl-trophy.svg"
              alt=""
              width="56"
              height="56"
              className={`size-14 shrink-0 ${celebrate ? "lesson-trophy-enter" : ""}`}
            />
          ) : (
            <SectionIcon grade={grade} unit={unit} skill={skill} />
          )}
          <div role="status" className="min-w-0 flex-1">
            <h2 className="text-base font-bold">
              {unitDone ? "Unit complete" : `${skillName(skill)} complete`}
            </h2>
            <p className="text-sm">
              Grade {grade} · Unit {unit} · {title}
            </p>
          </div>
          <CompletionRing count={completed.size} />
          <div className="flex w-full flex-col gap-2 sm:flex-row">
            {unitDone && unit < 12 && (
              <LessonSkillLink grade={grade} unit={unit + 1} className={buttonClass}>
                Continue to Unit {unit + 1} →
              </LessonSkillLink>
            )}
            {!unitDone && next && (
              <LessonSkillLink grade={grade} unit={unit} skill={next} className={buttonClass}>
                Continue to {skillName(next)} →
              </LessonSkillLink>
            )}
            {unitDone && (
              <Link to="/progress" className={buttonClass}>
                View My Progress
              </Link>
            )}
          </div>
        </section>
      )}
    </finishActivity.Provider>
  );
}
