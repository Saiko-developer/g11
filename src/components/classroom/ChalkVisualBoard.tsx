import { useMemo, useState, type ReactNode } from "react";
import { boardTextParts } from "@/lib/classroom/intelligent-board";
import { type VisualItem, type VisualScene } from "@/lib/classroom/chalk-scene";
import { visualTimeline, visibleAt } from "@/lib/classroom/chalk-timeline";

type Ask = ((text: string) => void) | undefined;

function Point({ text, onAsk, children }: { text: string; onAsk: Ask; children?: ReactNode }) {
  return onAsk ? (
    <button
      type="button"
      data-board-element
      aria-label={`Ask Saya Owl about ${text}`}
      className="max-w-full cursor-pointer rounded-sm text-left [overflow-wrap:anywhere] hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-amber-300"
      onClick={() => onAsk(text)}
    >
      {children ?? text}
    </button>
  ) : (
    <span className="[overflow-wrap:anywhere]">{children ?? text}</span>
  );
}

function Marked({ text, phrases }: { text: string; phrases: string[] }) {
  return (
    <>
      {boardTextParts(text, phrases).map((part, index) =>
        part.focus ? (
          <mark key={index} className="rounded-sm bg-amber-200/20 px-0.5 text-amber-100">
            {part.text}
          </mark>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
}

// Adapted from Chalk's progressive SVG outline renderer (MIT, 2026).
// strokeDashoffset is a pure function of media time, so seeking and pausing
// do not leave animations running. No authored or AI-supplied SVG strings.
function ChalkConnector({ symbol, progress }: { symbol: "→" | "↔" | "="; progress: number }) {
  return (
    <svg
      aria-label={symbol}
      data-board-token
      role="img"
      width="40"
      height="22"
      viewBox="0 0 40 22"
      className="shrink-0 text-amber-200"
    >
      <title>{symbol}</title>
      <path
        d={
          symbol === "="
            ? "M7 8 Q19 6 33 8 M7 15 Q19 13 33 15"
            : symbol === "↔"
              ? "M2 11 Q19 8 37 11 M8 5 L2 11 L8 17 M31 5 L37 11 L31 17"
              : "M2 11 Q19 8 37 11 M31 5 L37 11 L31 17"
        }
        pathLength={1}
        strokeDasharray={1}
        strokeDashoffset={1 - progress}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="motion-reduce:[stroke-dashoffset:0]"
      />
    </svg>
  );
}

function ChalkUnderline({ progress }: { progress: number }) {
  return (
    <svg
      aria-hidden="true"
      className="mt-0.5 h-2 w-full motion-reduce:hidden"
      viewBox="0 0 96 8"
      preserveAspectRatio="none"
    >
      <path
        d="M2 5 Q42 1 94 4"
        pathLength={1}
        strokeDasharray={1}
        strokeDashoffset={1 - progress}
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

const roleColors = {
  subject: "border-sky-300/50 bg-sky-300/10 text-sky-100",
  noun: "border-sky-300/50 bg-sky-300/10 text-sky-100",
  verb: "border-rose-300/50 bg-rose-300/10 text-rose-100",
  appositive: "border-amber-300/50 bg-amber-300/10 text-amber-100",
  modifier: "border-emerald-300/50 bg-emerald-300/10 text-emerald-100",
  punctuation: "border-transparent text-amber-200",
  neutral: "border-transparent text-emerald-50",
};
const block =
  "min-w-0 max-w-full rounded-lg border px-3 py-2 leading-loose [overflow-wrap:anywhere]";

function VisualPoint({
  item,
  progress,
  onAsk,
}: {
  item: VisualItem;
  progress: number;
  onAsk: Ask;
}) {
  switch (item.kind) {
    case "sentence":
      return (
        <section aria-label="Current sentence" className="space-y-3">
          <p lang="en" className="text-xl font-semibold leading-loose sm:text-2xl">
            <Point text={item.english} onAsk={onAsk}>
              <Marked text={item.english} phrases={item.focus} />
            </Point>
          </p>
          {item.burmese && (
            <p lang="my" className="text-base leading-loose text-emerald-100">
              <Point text={item.burmese} onAsk={onAsk}>
                <Marked text={item.burmese} phrases={item.focus} />
              </Point>
            </p>
          )}
        </section>
      );
    case "formula":
      return (
        <section aria-label="Rule structure" className="flex flex-wrap items-center gap-2">
          {item.parts.map((part, index) =>
            part === "→" || part === "↔" || part === "=" ? (
              <ChalkConnector key={index} symbol={part} progress={progress} />
            ) : part === "+" ? (
              <span key={index} data-board-token className="text-lg text-amber-200">
                +
              </span>
            ) : (
              <div
                key={index}
                className={`${block} ${index % 4 === 0 ? "border-sky-300/50 text-sky-100" : "border-amber-300/50 text-amber-100"} bg-white/5 font-semibold sm:text-lg`}
              >
                <Point text={part} onAsk={onAsk} />
                <ChalkUnderline progress={progress} />
              </div>
            ),
          )}
        </section>
      );
    case "parts":
      return (
        <section aria-label="Sentence structure" className="flex flex-wrap items-start gap-2">
          {item.parts.map((part, index) => (
            <div key={index} className="min-w-0 max-w-full">
              <div className={`${block} ${roleColors[part.role ?? "neutral"]} text-lg font-medium`}>
                <Point text={part.text.trim()} onAsk={part.text.trim() ? onAsk : undefined}>
                  {part.text}
                </Point>
              </div>
              {part.label && (
                <p className="mt-1 max-w-48 text-xs leading-loose text-emerald-200">{part.label}</p>
              )}
            </div>
          ))}
        </section>
      );
    case "comparison":
      return (
        <section aria-label="Grammar comparison" className="grid gap-4 sm:grid-cols-2">
          {item.entries.map((entry, index) => (
            <div key={index} className={`${block} border-emerald-300/25 bg-white/5`}>
              <p className="text-sm text-emerald-300">{entry.title}</p>
              <p className="mt-1 text-lg font-semibold">
                <Point text={entry.pattern} onAsk={onAsk} />
              </p>
              <p className="mt-1 text-sm">{entry.reason}</p>
            </div>
          ))}
        </section>
      );
    case "focus":
      return (
        <section aria-label="Key phrases" className="flex flex-wrap gap-2">
          {item.phrases.map((phrase) => (
            <mark
              key={phrase}
              className={`${block} border-amber-300/35 bg-amber-200/10 font-semibold text-amber-100`}
            >
              <Point text={phrase} onAsk={onAsk} />
            </mark>
          ))}
        </section>
      );
    case "note":
      return (
        <p
          lang="my"
          className="border-l-2 border-emerald-300/60 pl-3 text-base leading-loose text-emerald-100"
        >
          <Point text={item.text} onAsk={onAsk} />
        </p>
      );
    case "question":
      return (
        <aside className="rounded-xl border border-sky-300/25 bg-sky-200/5 p-3 leading-loose text-sky-100">
          <p className="mb-1 text-xs font-semibold text-sky-200">စဉ်းစားကြည့်ပါ</p>
          <p>
            <Point text={item.text} onAsk={onAsk} />
          </p>
        </aside>
      );
  }
}

export function ChalkVisualBoard({
  scene,
  transcript,
  elapsed,
  duration,
  manual,
  onAsk,
  onClassic,
}: {
  scene: VisualScene;
  transcript: string;
  elapsed: number;
  duration: number;
  manual: boolean;
  onAsk?: Ask;
  onClassic: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const timed = !scene.alreadyTimed && !manual && !showAll;
  const timeline = useMemo(
    () => visualTimeline(scene.items, transcript, timed ? duration : 0),
    [scene, transcript, timed, duration],
  );
  const items = visibleAt(timeline, elapsed);
  const progressive = timeline.some((point) => point.timed);
  return (
    <article
      aria-label="Classroom whiteboard"
      className="min-w-0 rounded-2xl bg-emerald-950 p-4 text-emerald-50 sm:p-7"
      style={{
        backgroundImage: "radial-gradient(rgb(167 243 208 / .09) 1px, transparent 1px)",
        backgroundSize: "20px 20px",
      }}
    >
      <div
        data-visual-toolbar
        className="mb-4 flex flex-wrap justify-end gap-2 text-xs text-emerald-200"
      >
        {progressive || showAll ? (
          <button
            type="button"
            aria-pressed={showAll}
            className="rounded-md border border-white/15 px-2 py-1 hover:bg-white/10"
            onClick={() => setShowAll(!showAll)}
          >
            {showAll ? "Follow audio" : "Show all points"}
          </button>
        ) : null}
        <button
          type="button"
          className="rounded-md border border-white/15 px-2 py-1 hover:bg-white/10"
          onClick={onClassic}
        >
          Classic board
        </button>
      </div>
      {scene.title && (
        <h2 className="mb-5 break-words text-2xl font-semibold leading-loose sm:text-3xl">
          {scene.title}
        </h2>
      )}
      <div className="space-y-5">
        {items
          .filter((point) => point.visible)
          .map(({ item, progress }) => (
            <div key={item.id} className="min-w-0">
              <VisualPoint item={item} progress={progress} onAsk={onAsk} />
            </div>
          ))}
        {items.every((point) => !point.visible) && (
          <p role="status" className="py-8 text-center text-sm text-emerald-200">
            အသံနဲ့အညီ သင်ထောက်ကူအချက်တွေ ပေါ်လာမယ်။
          </p>
        )}
      </div>
      <details className="mt-6 text-sm text-emerald-200">
        <summary className="cursor-pointer">ဆရာပြောစာသား ကြည့်မယ်</summary>
        <p className="mt-3 whitespace-pre-wrap break-words leading-loose">{transcript}</p>
      </details>
    </article>
  );
}
