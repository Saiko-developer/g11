import type { Grade12BoardSupport } from "@/lib/classroom/grade12-board";
import type { ReadingCue } from "@/lib/classroom/reading-cues";
import { boardTextParts, intelligentBoard } from "@/lib/classroom/intelligent-board";

const colors = ["text-sky-200", "text-amber-200", "text-rose-200", "text-emerald-200"];

function SourceText({ text, phrases }: { text: string; phrases: string[] }) {
  return (
    <>
      {boardTextParts(text, phrases).map((part, i) =>
        part.formula ? (
          <span key={i} className="font-semibold">
            {part.text.split(/(\s(?:\+|→|↔)\s)/u).map((token, j) => (
              <span
                key={j}
                className={j % 2 ? "text-emerald-300" : colors[(j / 2) % colors.length]}
              >
                {token}
              </span>
            ))}
          </span>
        ) : part.focus ? (
          <mark key={i} className="rounded bg-amber-200/20 font-semibold text-amber-100">
            {part.text}
          </mark>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}

export function IntelligentWhiteboard({
  transcript,
  support,
  cue,
}: {
  transcript: string;
  support: Grade12BoardSupport;
  cue?: ReadingCue;
}) {
  const { pair, excerpt, phrases, active } = intelligentBoard(transcript, support, cue);
  return (
    <article
      aria-label="Classroom whiteboard"
      className="min-w-0 rounded-2xl bg-emerald-950 p-5 text-emerald-50 md:p-8"
    >
      {pair && (
        <section aria-label="Current sentence" className="space-y-3">
          <p
            lang="en"
            className="whitespace-pre-wrap break-words text-xl font-semibold leading-loose md:text-2xl"
          >
            <SourceText text={pair.english} phrases={phrases} />
          </p>
          <p
            lang="my"
            className="whitespace-pre-wrap break-words text-base leading-loose text-emerald-100"
          >
            <SourceText text={pair.burmese} phrases={phrases} />
          </p>
        </section>
      )}
      {excerpt && (
        <section
          aria-label="Teaching notes"
          aria-live="polite"
          className={
            pair ? "mt-5 space-y-3 text-base leading-loose" : "space-y-3 text-base leading-loose"
          }
        >
          <p className="whitespace-pre-wrap break-words">
            <SourceText text={excerpt} phrases={phrases} />
          </p>
        </section>
      )}
      {(pair || active) && (
        <details className="mt-5 text-sm text-emerald-200">
          <summary className="cursor-pointer">ဆရာပြောစာသား ကြည့်မယ်</summary>
          <p className="mt-3 whitespace-pre-wrap break-words leading-loose">{transcript}</p>
        </details>
      )}
    </article>
  );
}
