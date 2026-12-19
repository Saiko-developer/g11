import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Grade12BoardSupport } from "@/lib/classroom/grade12-board";
import { IntelligentWhiteboard } from "./IntelligentWhiteboard";
import { WritingWhiteboard } from "./WritingWhiteboard";
import { GrammarWhiteboard } from "./GrammarWhiteboard";
import { readingCueSentences, type ReadingCue } from "@/lib/classroom/reading-cues";
import grade10Notes from "@/data/classroom/grade10-unit1-board-notes.json";
import { stepAt, type ReadingLesson } from "@/lib/classroom/types";

function HighlightedSentence({ text, phrases }: { text: string; phrases: string[] }) {
  const parts: { text: string; highlight: boolean }[] = [];
  let start = 0;
  while (start < text.length) {
    const matches = phrases
      .filter(Boolean)
      .map((phrase) => ({ phrase, index: text.indexOf(phrase, start) }))
      .filter((match) => match.index >= 0)
      .sort((a, b) => a.index - b.index || b.phrase.length - a.phrase.length);
    const match = matches[0];
    if (!match) {
      parts.push({ text: text.slice(start), highlight: false });
      break;
    }
    if (match.index > start) parts.push({ text: text.slice(start, match.index), highlight: false });
    parts.push({ text: match.phrase, highlight: true });
    start = match.index + match.phrase.length;
  }
  return (
    <>
      {parts.map((part, i) =>
        part.highlight ? (
          <mark key={i} className="rounded bg-amber-200 px-1 text-emerald-950">
            {part.text}
          </mark>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}

function ClipContentFade({ cursor, children }: { cursor: number; children: ReactNode }) {
  const currentRef = useRef<HTMLDivElement>(null);
  const outgoingRef = useRef<HTMLDivElement>(null);
  const previous = useRef<{ cursor: number; content: ReactNode } | null>(null);
  const [outgoing, setOutgoing] = useState<{ cursor: number; content: ReactNode } | null>(null);

  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = { cursor, content: children };
    if (!last || last.cursor === cursor) return;
    if (
      typeof currentRef.current?.animate !== "function" ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      setOutgoing(null);
      return;
    }
    setOutgoing(last);
  }, [children, cursor]);

  useLayoutEffect(() => {
    if (!outgoing || !currentRef.current || !outgoingRef.current) return;
    const exit = outgoingRef.current.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 130,
      easing: "ease-out",
      fill: "forwards",
    });
    const enter = currentRef.current.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 240,
      easing: "ease-out",
    });
    enter.onfinish = () => setOutgoing((current) => (current === outgoing ? null : current));
    return () => {
      enter.cancel();
      exit.cancel();
    };
  }, [outgoing]);

  return (
    <div className="relative overflow-hidden">
      <div ref={currentRef}>{children}</div>
      {outgoing && (
        <div
          ref={outgoingRef}
          className="pointer-events-none absolute inset-x-0 top-0"
          aria-hidden
          inert
        >
          {outgoing.content}
        </div>
      )}
    </div>
  );
}

export function ReadingWhiteboard({
  lesson,
  cursor,
  completed,
  total,
  transcript,
  support,
  readingCue,
  fadeClipChanges = false,
}: {
  lesson: ReadingLesson;
  cursor: number;
  completed: number;
  total: number;
  transcript: string;
  support?: Grade12BoardSupport;
  readingCue?: ReadingCue;
  fadeClipChanges?: boolean;
}) {
  if (support && transcript.trim() && (lesson.grade === 12 || support.scriptFaithful) && (!readingCue || readingCue.stage === "progressive")) {
    return <IntelligentWhiteboard transcript={transcript} support={support} cue={readingCue} />;
  }
  if (support?.scriptFaithful) {
    const cue = readingCue?.stage === "progressive" ? readingCue : undefined;
    const pair = support.currentSentence;
    const points = cue ? [...cue.notes, ...cue.formulas] : pair ? [...support.notes, ...support.formulas] : [];
    const uniquePoints = [...new Set(points)].filter(point =>
      !pair || (!pair.english.includes(point) && !pair.burmese.includes(point))
    );
    return (
      <article aria-label="Classroom whiteboard" className="min-w-0 rounded-3xl border-8 border-stone-700 bg-emerald-950 p-5 text-emerald-50 shadow-xl md:p-8">
        {pair ? (
          <section aria-label="Current sentence" className="space-y-3">
            <p lang="en" className="text-xl font-semibold leading-loose md:text-2xl">
              <HighlightedSentence text={pair.english} phrases={cue?.focus ?? []} />
            </p>
            <p lang="my" className="text-base leading-loose text-emerald-100">
              <HighlightedSentence text={pair.burmese} phrases={cue?.focus ?? []} />
            </p>
          </section>
        ) : null}
        {uniquePoints.length > 0 ? (
          <section aria-label="Teaching notes" aria-live="polite" className="mt-5 space-y-3 border-t border-emerald-700/50 pt-4 text-base leading-loose">
            {uniquePoints.map(point => <p key={point}><HighlightedSentence text={point} phrases={cue?.focus ?? []} /></p>)}
          </section>
        ) : !cue && !pair ? (
          <p className="mt-4 whitespace-pre-wrap text-base leading-loose">{transcript}</p>
        ) : null}
        {(cue || pair) && (
          <details className="mt-5 border-t border-emerald-700/50 pt-3 text-sm text-emerald-100">
            <summary className="cursor-pointer">ဆရာပြောစာသား ကြည့်မယ်</summary>
            <p className="mt-3 whitespace-pre-wrap leading-loose">{transcript}</p>
          </details>
        )}
      </article>
    );
  }
  if (readingCue?.stage === "progressive") {
    return (
      <article aria-label="Classroom whiteboard" className="min-w-0 rounded-3xl border-8 border-stone-700 bg-emerald-950 p-5 text-emerald-50 shadow-xl md:p-8">
        <ClipContentFade cursor={cursor * 10 + Number(readingCue.id.split(":").pop() ?? 0)}>
          <div className="space-y-4" aria-live="polite">
            <div data-board-chrome className="flex justify-between gap-3 border-b border-emerald-700/50 pb-3 text-xs text-emerald-200"><span>Teaching point</span><span>{completed} / {total}</span></div>
            <h2 className="text-xl font-semibold leading-loose md:text-2xl">{readingCue.title}</h2>
            {readingCue.focus.length > 0 && <div className="flex flex-wrap gap-2">{readingCue.focus.map((phrase,i)=><mark key={i} className="rounded bg-amber-200 px-1 text-emerald-950">{phrase}</mark>)}</div>}
            <ul className="list-disc space-y-2 pl-5 text-base leading-loose">{readingCue.notes.map((note,i)=><li key={i}>{note}</li>)}</ul>
            {readingCue.formulas.map((formula,i)=><p key={i} className="rounded bg-emerald-900/60 p-3 font-mono text-emerald-100">{formula}</p>)}
            {readingCue.example && <p className="border-t border-emerald-700/50 pt-3 leading-loose">{readingCue.example}</p>}
          </div>
        </ClipContentFade>
      </article>
    );
  }
  if (lesson.section === "writing" && lesson.teachingMethod === "point-first")
    return (
      <WritingWhiteboard
        lesson={lesson}
        cursor={cursor}
        completed={completed}
        total={total}
        transcript={transcript}
        support={support}
      />
    );
  if (lesson.section === "grammar" && lesson.teachingMethod === "rule-first")
    return (
      <GrammarWhiteboard
        lesson={lesson}
        cursor={cursor}
        completed={completed}
        total={total}
        transcript={transcript}
        support={support}
      />
    );
  const { segment } = stepAt(lesson, cursor);
  const stage = support ? 2 : cursor % 4;
  const entry = grade10Notes.find((item) => item.id === segment.id);
  const cue = readingCue
    ? readingCue.notes.length
      ? readingCue
      : undefined
    : (support ??
      (stage === 2 ? entry?.meaning : stage === 3 ? entry?.grammar : undefined) ??
      ((stage === 2 || stage === 3 || !!lesson.teachingMethod) && lesson.section && segment.notes
        ? { focus: segment.focus ?? [], notes: segment.notes, example: "", incorrect: undefined }
        : undefined));
  const group = readingCue ? readingCueSentences(readingCue) : [];
  const currentSentence = !lesson.section ? support?.currentSentence : undefined;
  const sentence = !lesson.section ? (currentSentence?.english ?? support?.example) : undefined;
  const remainingFocus = support?.focus.filter(
    (phrase) =>
      !(sentence ?? segment.english).includes(phrase) && !support.example?.includes(phrase),
  );
  const content = (
    <>
      <div data-board-chrome className="mb-5 flex items-center justify-between gap-3 border-b border-emerald-700/50 pb-3 text-xs text-emerald-200">
        <span>
          ဒီနေ့မှတ်စု ·{" "}
          {readingCue ? (
            readingCue.title
          ) : (
            <>
              {lesson.section ? "Teaching point" : "Sentence"}{" "}
              {support ? cursor + 1 : Math.floor(cursor / 4) + 1}
            </>
          )}
          {sentence && support?.title !== sentence && ` · ${support?.title}`}
        </span>
        <span>
          {completed} / {total}
        </span>
      </div>
      {readingCue ? (
        <div key={readingCue.id} className="space-y-3" aria-live="polite">
          {group.length ? (
            group.map((item) => (
              <div key={item.id}>
                <p lang="en" className="text-xl font-semibold leading-loose md:text-2xl">
                  <HighlightedSentence text={item.english} phrases={readingCue.focus} />
                </p>
                {readingCue.stage === "translation" && (
                  <p
                    aria-label="Burmese translation"
                    lang="my"
                    className="mt-5 text-base leading-loose text-emerald-100"
                  >
                    {item.translation}
                  </p>
                )}
              </div>
            ))
          ) : (
            <p className="text-xl font-semibold leading-loose md:text-2xl">{readingCue.title}</p>
          )}
        </div>
      ) : currentSentence ? (
        <section aria-label="Current sentence" className="space-y-3" aria-live="polite">
          <h2 className="text-sm font-semibold text-emerald-200">Current sentence</h2>
          <p lang="en" className="text-xl font-semibold leading-loose md:text-2xl">
            <HighlightedSentence text={currentSentence.english} phrases={support?.focus ?? []} />
          </p>
          <p lang="my" className="text-base leading-loose text-emerald-100">
            {currentSentence.burmese}
          </p>
        </section>
      ) : (
        <>
          <p lang="en" className="text-xl font-semibold leading-loose md:text-2xl">
            <HighlightedSentence
              text={sentence ?? segment.english}
              phrases={cue?.focus ?? segment.focus ?? []}
            />
          </p>
          {!support && stage === 1 && !lesson.teachingMethod && (
            <p
              aria-label="Burmese translation"
              lang="my"
              className="mt-5 text-base leading-loose text-emerald-100"
            >
              {segment.translation}
            </p>
          )}
        </>
      )}
      {cue && (
        <section
          aria-label="Teaching notes"
          aria-live="polite"
          className="mt-6 space-y-4 rounded-xl border-l-4 border-amber-300 bg-emerald-900/60 p-4"
        >
          <h2 className="text-sm font-semibold text-amber-200">
            {readingCue
              ? readingCue.formulas.length
                ? "Grammar · မှတ်ထားမယ်"
                : "အဓိကအချက်"
              : lesson.teachingMethod === "point-first"
                ? "စဉ်းစားပြီး ရေးမယ်"
                : stage === 2
                  ? "အဓိကအချက်"
                  : "Grammar · မှတ်ထားမယ်"}
          </h2>
          {!readingCue && remainingFocus?.length ? (
            <ul className="flex flex-wrap gap-2" aria-label="Highlighted phrases">
              {remainingFocus.map((phrase) => (
                <li key={phrase}>
                  <mark className="rounded bg-amber-200 px-1 text-emerald-950">{phrase}</mark>
                </li>
              ))}
            </ul>
          ) : null}
          <ul className="list-disc space-y-2 pl-5 text-base leading-loose">
            {cue.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
          {(readingCue?.formulas ?? support?.formulas)?.map((formula) => (
            <p key={formula} className="font-mono text-emerald-100">
              {formula}
            </p>
          ))}
          {cue.example && (!sentence || cue.incorrect) && (
            <div className="space-y-2 border-t border-emerald-700/60 pt-3 text-sm leading-loose">
              <p>
                <span className="mr-2 font-semibold text-emerald-200">
                  {cue.incorrect ? "မှန်" : "ဥပမာ"}
                </span>
                {support ? (
                  <HighlightedSentence text={cue.example} phrases={cue.focus} />
                ) : (
                  cue.example
                )}
              </p>
              {cue.incorrect && (
                <p>
                  <span className="mr-2 font-semibold text-rose-200">မသုံးရ</span>
                  <span className="line-through decoration-rose-300">{cue.incorrect}</span>
                </p>
              )}
            </div>
          )}
          {!readingCue && support?.check && (
            <p className="border-t border-emerald-700/60 pt-3 text-emerald-200">{support.check}</p>
          )}
        </section>
      )}
    </>
  );
  return (
    <article
      aria-label="Classroom whiteboard"
      className="min-w-0 rounded-3xl border-8 border-stone-700 bg-emerald-950 p-5 text-emerald-50 shadow-xl md:p-8"
    >
      {fadeClipChanges ? <ClipContentFade cursor={cursor}>{content}</ClipContentFade> : content}
      <details className="mt-6 border-t border-emerald-700/50 pt-4 text-sm text-emerald-200">
        <summary className="cursor-pointer">ဆရာပြောစာသား ကြည့်မယ်</summary>
        <p lang="my" className="mt-3 whitespace-pre-wrap leading-loose">
          {transcript}
        </p>
      </details>
    </article>
  );
}
