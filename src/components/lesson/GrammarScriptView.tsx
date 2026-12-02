/**
 * Renders the hand-written grammar scripts from `src/data/grammar/*` exactly as
 * authored — no AI-generated prose. Each section offers two views:
 * "Text Explanation" (default) and "Oral Explanation".
 *
 * Grade 12 also uses the Audio Manager catalog for oral playback.
 */
import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { BookOpen, Loader2, Mic, Pause, Play, Volume2 } from "lucide-react";

import { OwlBadge } from "@/components/lesson/ExerciseKit";
import { Button } from "@/components/ui/button";
import {
  grammarSupportCues,
  grammarSupportExample,
  localGrammarClipNote,
  readGrammarSupport,
  readVerifiedGrammarHeader,
  verifiedGrammarCueIndex,
  type GrammarSupportCue,
  type VerifiedGrammarCue,
} from "@/lib/grammarSpeechNote";
import { chunkScript } from "@/lib/grammarSpeechChunks";
import { sanitizeForSpeech } from "@/lib/sanitizeSpeech";
import type { GrammarSection, UnitGrammar } from "@/data/grammar/types";

type Mode = "text" | "oral";

type OralNotesView = ComponentType<{ section: GrammarSection; activeSegment?: number | null }>;

export function GrammarScriptView({
  grammar,
  OralNotes,
}: {
  grammar: UnitGrammar;
  OralNotes?: OralNotesView;
}) {
  const [activeOralSection, setActiveOralSection] = useState<string | null>(null);
  return (
    <div className="space-y-6">
      {grammar.sections.map((section) => (
        <GrammarSectionCard
          key={section.id}
          section={section}
          OralNotes={OralNotes}
          activeOralSection={activeOralSection}
          openOralSection={setActiveOralSection}
        />
      ))}
    </div>
  );
}

function GrammarSectionCard({
  section,
  OralNotes,
  activeOralSection,
  openOralSection,
}: {
  activeOralSection: string | null;
  openOralSection: (id: string) => void;
  section: GrammarSection;
  OralNotes?: OralNotesView;
}) {
  const [mode, setMode] = useState<Mode | null>(null);
  const grade12 = section.id.startsWith("grade12-unit");
  const speech = useCloudSpeech(
    section.id.startsWith("grade11-unit1-"),
    grade12 ? section.id : undefined,
  );
  const { stop } = speech;

  useEffect(() => {
    if (activeOralSection !== section.id && mode === "oral") {
      stop();
      setMode(null);
    }
  }, [activeOralSection, mode, section.id, stop]);

  // Stop audio instantly when leaving oral mode or unmounting the card.
  useEffect(() => {
    if (mode !== "oral") stop();
  }, [mode, stop]);
  useEffect(() => () => stop(), [stop]);

  const busy = speech.status === "loading";
  const active = speech.status === "playing" || speech.status === "paused";

  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <header>
        <h3 className="text-lg font-bold leading-tight">{section.titleEn}</h3>
        <p className="text-sm text-muted-foreground">{section.titleMy}</p>
      </header>

      <div className="mt-4 inline-flex rounded-xl border border-border bg-background p-1">
        <Button
          type="button"
          size="sm"
          variant={mode === "text" ? "default" : "ghost"}
          className="gap-1.5 rounded-lg"
          onClick={() => setMode((m) => (m === "text" ? null : "text"))}
          aria-pressed={mode === "text"}
        >
          <BookOpen className="h-3.5 w-3.5" /> Text Explanation
        </Button>
        <Button
          type="button"
          size="sm"
          variant={mode === "oral" ? "default" : "ghost"}
          className="gap-1.5 rounded-lg"
          onClick={() => {
            if (mode !== "oral") openOralSection(section.id);
            setMode(mode === "oral" ? null : "oral");
          }}
          aria-pressed={mode === "oral"}
          aria-busy={mode === "oral" && busy}
        >
          {mode === "oral" && busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : mode === "oral" && active ? (
            <Volume2 className="h-3.5 w-3.5 animate-pulse" />
          ) : (
            <Mic className="h-3.5 w-3.5" />
          )}
          {mode === "oral" && busy
            ? "Loading audio…"
            : mode === "oral" && speech.status === "paused"
              ? "Oral Explanation • Paused"
              : mode === "oral" && active
                ? "Oral Explanation • Playing"
                : "Oral Explanation"}
        </Button>
      </div>

      {mode === "text" ? (
        <TextMode section={section} />
      ) : mode === "oral" ? (
        <OralMode section={section} speech={speech} OralNotes={OralNotes} grade12={grade12} />
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">
          ရှင်းလင်းချက်ကို ဘယ်လိုကြည့်ချင်လဲ ရွေးပါ — စာဖြင့် (Text) သို့မဟုတ် အသံဖြင့် (Oral)။
        </p>
      )}
    </section>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-background p-3">
      <p className="text-xs font-semibold text-primary">{title}</p>
      <div className="mt-1 space-y-2 text-sm leading-relaxed">{children}</div>
    </div>
  );
}

type TextTab = "rules" | "combine" | "traps";

const TEXT_TABS: { id: TextTab; label: string }[] = [
  { id: "rules", label: "📘 စည်းမျဉ်းနှင့် ပုံစံ" },
  { id: "combine", label: "🔀 ဝါကျပေါင်းနည်း" },
  { id: "traps", label: "⚠️ စာမေးပွဲ သတိပြုရန်" },
];

function TextMode({ section }: { section: GrammarSection }) {
  const t = section.text;
  const [tab, setTab] = useState<TextTab>("rules");
  const main = t.formulas[0];

  return (
    <div className="mt-4 space-y-3">
      {/* 15-second quick card */}
      <div className="rounded-xl border-2 border-primary/40 bg-primary/5 p-4">
        <p className="text-xs font-bold uppercase tracking-wide text-primary">
          ⚡ ၁၅ စက္ကန့် အနှစ်ချုပ် (Quick Card)
        </p>
        {t.whatMy[0] && <p className="mt-2 text-sm leading-relaxed">{t.whatMy[0]}</p>}
        {main && (
          <>
            <p className="mt-3 inline-block rounded-md bg-background px-2 py-1 font-mono text-xs font-semibold">
              {main.formula}
            </p>
            <p className="mt-2 text-sm font-semibold">✔ {main.exampleEn}</p>
            <p className="text-sm text-muted-foreground">{main.exampleMy}</p>
          </>
        )}
      </div>

      <div role="tablist" className="flex flex-wrap gap-1 rounded-xl border border-border bg-background p-1">
        {TEXT_TABS.map((x) => (
          <Button
            key={x.id}
            type="button"
            role="tab"
            size="sm"
            aria-selected={tab === x.id}
            variant={tab === x.id ? "default" : "ghost"}
            className="flex-1 rounded-lg text-xs"
            onClick={() => setTab(x.id)}
          >
            {x.id === "combine" ? (t.transformation.labelMy ?? x.label) : x.label}
          </Button>
        ))}
      </div>

      {tab === "rules" && (
        <div className="space-y-3">
          <Block title="၁။ ဘာလဲ? (What)">
            {t.whatMy.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </Block>
          <Block title="၂။ ဘာကြောင့် သုံးလဲ? (Why)">
            {t.whyMy.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </Block>
          {t.examples?.length ? (
            <Block title="စာအုပ်မှ ဥပမာများ">
              <ul className="space-y-3">
                {t.examples.map(({ en, my }) => (
                  <li key={en}>
                    <p lang="en" className="whitespace-pre-line font-medium">{en}</p>
                    <p lang="my">{my}</p>
                  </li>
                ))}
              </ul>
            </Block>
          ) : null}
          <Block title="၃။ ရွှေစည်းမျဉ်းများ (Golden Rules)">
            <ol className="space-y-2">
              {t.goldenRulesMy.map((r, i) => (
                <li key={i} className="flex gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                    {i + 1}
                  </span>
                  <span>{r}</span>
                </li>
              ))}
            </ol>
          </Block>
          <Block title="၄။ ဝါကျတည်ဆောက်ပုံ (Formulas)">
            <div className="space-y-3">
              {t.formulas.map((f, i) => (
                <div key={i} className="rounded-md border border-border p-2">
                  <p className="text-xs font-semibold text-primary">{f.labelMy}</p>
                  <p className="mt-1 font-mono text-xs">{f.formula}</p>
                  <p className="mt-2 flex flex-wrap gap-1">
                    {f.parts.map((p, j) => (
                      <span key={j} className="rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-sm">
                        {p.chunk}
                        <span className="ml-1 text-[10px] text-primary">{p.role}</span>
                      </span>
                    ))}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">{f.exampleMy}</p>
                  <ul className="mt-2 space-y-1">
                    {f.parts.map((p, j) => (
                      <li key={j} className="text-xs">
                        <span className="font-semibold">{p.chunk}</span> — {p.glossMy}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </Block>
        </div>
      )}

      {tab === "combine" && (
        <Block title="🔀 Before vs After">
          <p className="text-xs font-semibold text-muted-foreground">BEFORE</p>
          <ul className="space-y-1">
            {t.transformation.beforeEn.map((s, i) => (
              <li key={i} className="rounded-md border border-border p-2 text-sm">
                {s}
              </li>
            ))}
          </ul>
          <p className="text-center text-lg">⬇</p>
          <p className="text-xs font-semibold text-primary">AFTER</p>
          <p className="rounded-md bg-primary/10 p-2 text-sm font-semibold">{t.transformation.afterEn}</p>
          <ol className="mt-2 space-y-2">
            {t.transformation.stepsMy.map((s, i) => (
              <li key={i} className="flex gap-2">
                <span className="shrink-0 text-xs font-bold text-primary">အဆင့် {i + 1}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
        </Block>
      )}

      {tab === "traps" && (
        <div className="space-y-2">
          {t.mistakes.map((m, i) => (
            <div key={i} className="rounded-lg border border-border bg-background p-3 text-sm">
              <p className="rounded-md bg-destructive/10 p-2 text-destructive line-through">✘ {m.wrongEn}</p>
              <p className="mt-1 rounded-md bg-primary/10 p-2 font-semibold">✔ {m.rightEn}</p>
              <p className="mt-2 leading-relaxed text-muted-foreground">💡 {m.whyMy}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Oral mode shows notes alongside the existing play/pause control.
 */
function OralMode({
  section,
  speech,
  OralNotes,
  grade12,
}: {
  grade12: boolean;
  OralNotes?: OralNotesView;
  section: GrammarSection;
  speech: CloudSpeech;
}) {
  const o = section.oral;
  // `scriptMy` is authored as concatenated string literals — joining happens at
  // build time, so this is already one clean Unicode string. Only strip markup.
  const spoken = sanitizeForSpeech(String(o.scriptMy));
  const { status, error, toggle, activeSegment, activeClip } = speech;
  const segments = grade12 ? undefined : o.segments?.map((segment) => segment.scriptMy);
  const startedRef = useRef(false);

  // Auto-read as soon as the Oral Explanation view opens.
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void toggle(spoken, segments);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loading = status === "loading";
  const playing = status === "playing";
  const timedNote = activeClip?.timeline[activeClip.cueIndex];
  const clipNote = activeClip && !timedNote
    ? localGrammarClipNote(section.id, activeClip.text, activeClip.index)
    : undefined;
  const note = timedNote ?? clipNote;
  const examples = !activeClip ? [] : (note
    ? [note.sentence]
    : activeClip.cues.slice(0, 4).map(({ sentence }) => sentence))
    .flatMap((sentence) => {
      const example = sentence && grammarSupportExample(section, sentence);
      return example && example.fromScript ? [example] : [];
    });
  const firstExample = examples[0];

  return (
    <div className="mt-4 space-y-3">
      <OwlBadge>
        <p className="font-semibold">ဆရာ ဇီးကွက်ရဲ့ ပါးစပ်ရှင်းပြချက် 🦉</p>
      </OwlBadge>

      <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs font-semibold text-primary">
            {OralNotes || !section.id.startsWith("grade11-")
              ? "📝 အသံနဲ့အတူ လိုက်ကြည့်ရန်"
              : "📝 မှတ်စု အကျဉ်းချုပ် (Short notes)"}
          </p>
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="h-8 w-8 shrink-0 rounded-full"
            disabled={loading}
            onClick={() => void toggle(spoken, segments)}
            aria-label={playing ? "Pause explanation" : "Play explanation"}
            aria-busy={loading}
            title={loading ? "အသံ ပြင်ဆင်နေသည်..." : playing ? "ခေတ္တရပ်ရန်" : "အသံဖွင့်ရန်"}
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : playing ? (
              <Pause className="h-4 w-4" />
            ) : (
              <Play className="h-4 w-4" />
            )}
          </Button>
        </div>

        {OralNotes ? (
          <OralNotes section={section} activeSegment={activeSegment} />
        ) : (
          <div className="mt-3 space-y-3">
            {activeClip ? (
              <section
                aria-label="Current grammar clip note"
                aria-live="polite"
                aria-atomic="true"
                className={`sticky top-4 z-10 space-y-2 rounded-xl border bg-card p-4 shadow-sm ${playing ? "border-primary/50 ring-1 ring-primary/10" : "border-border"}`}
              >
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span lang="my">
                    {playing ? "လက်ရှိရှင်းပြနေသည့်အပိုင်း" : "နောက်ဆုံးဖွင့်ထားသည့်အပိုင်း"}
                  </span>
                  {timedNote ? (
                    <span>{activeClip.cueIndex + 1} / {activeClip.timeline.length}</span>
                  ) : activeClip.total > 1 ? (
                    <span>{activeClip.index + 1} / {activeClip.total}</span>
                  ) : null}
                </div>
                <h4 className="font-semibold text-primary">{note?.title ?? section.titleEn}</h4>
                <p
                  lang="my"
                  aria-current={playing ? "true" : undefined}
                  className={`rounded-lg border-l-4 p-3 text-sm leading-relaxed ${playing ? "border-primary bg-primary/5" : "border-border bg-muted/30"}`}
                >
                  {note?.rule ?? firstExample?.rule ?? o.note.ideaMy}
                </p>
                {!timedNote && (firstExample?.formula ?? o.note.formula) && (
                  <p className="break-words rounded-lg bg-muted/40 px-3 py-2 font-mono text-sm text-primary">
                    {firstExample?.formula ?? o.note.formula}
                  </p>
                )}
                {examples.map((example, index) => (
                  <div key={example.sentence} className="space-y-1 rounded-lg border border-border bg-background/70 px-3 py-2">
                    <p lang="en" className="text-base leading-relaxed">
                      <SupportHighlight sentence={example.sentence} focus={example.focus} />
                    </p>
                    {example.translation && <p lang="my" className="text-sm text-muted-foreground">{example.translation}</p>}
                    {index > 0 && example.rule && <p lang="my" className="text-sm text-muted-foreground">{example.rule}</p>}
                  </div>
                ))}
              </section>
            ) : loading ? (
              <p lang="my" role="status" className="text-sm text-muted-foreground">
                အသံနှင့် မှတ်စု ပြင်ဆင်နေပါတယ်…
              </p>
            ) : null}
            <details className="rounded-xl border border-border bg-background p-3">
              <summary className="cursor-pointer text-sm font-medium">
                မှတ်စုအပြည့်ကို ဖွင့်ကြည့်မယ်
              </summary>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed">
                {summarise(section).map((bullet, i) => (
                  <li key={i}>{bullet}</li>
                ))}
              </ul>
              <p className="mt-3 font-mono text-xs">{o.note.formula}</p>
              <ul className="mt-2 space-y-1">
                {o.note.examples.map((example, i) => (
                  <li key={i} className="text-sm">
                    <span lang="en" className="font-medium">
                      {example.en}
                    </span>
                    <span lang="my" className="text-muted-foreground">
                      {" "}
                      — {example.my}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          </div>
        )}

        {status === "error" ? (
          <p className="mt-3 text-xs text-destructive">
            အသံ ဖွင့်၍ မရပါ။ ထပ်မံကြိုးစားကြည့်ပါ။{error ? ` (${error})` : ""}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function SupportHighlight({ sentence, focus }: { sentence: string; focus: string[] }) {
  if (!focus.length) return sentence;
  const expressions = [...focus].sort((a, b) => b.length - a.length)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = new RegExp(`((?<![\\w])(?:${expressions.join("|")})(?![\\w]))`, "gi");
  return sentence.split(pattern).map((part, i) =>
    i % 2 ? <mark key={i} className="rounded bg-primary/15 px-0.5 font-semibold text-primary">{part}</mark> : part,
  );
}

/** Turn the cheat-sheet idea + golden rules into short scannable bullets. */
function summarise(section: GrammarSection): string[] {
  const fromIdea = section.oral.note.ideaMy
    .split(/(?<=။)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  const rules = section.text.goldenRulesMy.map((r) => r.trim()).filter(Boolean);
  return [...fromIdea, ...rules].slice(0, 6);
}

type SpeechStatus = "idle" | "loading" | "playing" | "paused" | "error";

type SpeechNotes = {
  cues: GrammarSupportCue[];
  timeline: VerifiedGrammarCue[];
};
type ActiveClip = SpeechNotes & { cueIndex: number; text: string; index: number; total: number };
type SpeechClip = SpeechNotes & { blob: Blob };

type CloudSpeech = {
  status: SpeechStatus;
  error: string | null;
  activeSegment: number | null;
  activeClip: ActiveClip | null;
  toggle: (text: string, segments?: string[]) => Promise<void>;
  stop: () => void;
};

function useCloudSpeech(cacheUnit1 = false, managedLesson?: string): CloudSpeech {
  const playbackRate = managedLesson && /^grade12-unit[24]-/.test(managedLesson) ? 0.95 : 1;
  const [status, setStatus] = useState<SpeechStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [activeSegment, setActiveSegment] = useState<number | null>(null);
  const [activeClip, setActiveClip] = useState<ActiveClip | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const finishRef = useRef<(() => void) | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlsRef = useRef<string[]>([]);
  const runIdRef = useRef(0);

  const cleanup = useCallback(() => {
    requestRef.current?.abort();
    requestRef.current = null;
    finishRef.current?.();
    const audio = audioRef.current;
    if (audio) {
      try {
        audio.pause();
      } catch {
        // ignore
      }
      audio.onended = null;
      audio.onerror = null;
      audio.ontimeupdate = null;
      audio.src = "";
      audioRef.current = null;
    }
    for (const url of urlsRef.current) URL.revokeObjectURL(url);
    urlsRef.current = [];
  }, []);

  const stop = useCallback(() => {
    runIdRef.current += 1;
    cleanup();
    setStatus("idle");
    setError(null);
    setActiveClip(null);
  }, [cleanup]);

  useEffect(() => () => stop(), [stop]);

  const fetchChunk = useCallback(
    async (text: string, index: number, signal: AbortSignal): Promise<SpeechClip | null> => {
      const res = await fetch("/api/tts", {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(
          managedLesson
            ? { grade12Grammar: { lessonId: managedLesson, index } }
            : {
                text,
                voice: "sarah",
                speed: 1.0,
                ...(cacheUnit1 ? { lessonCache: "grade11-unit1" } : {}),
              },
        ),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new Error(`TTS ${res.status}${detail ? `: ${detail.slice(0, 120)}` : ""}`);
      }
      if (res.status === 204) return null;
      return {
        blob: await res.blob(),
        cues: managedLesson ? readGrammarSupport(res.headers.get("X-Lesson-Support"))
          : cacheUnit1 ? [] : grammarSupportCues(text),
        timeline: managedLesson && res.headers.get("X-Lesson-Audio") === "approved-mp3"
          ? readVerifiedGrammarHeader(res.headers.get("X-Lesson-Timeline"))
          : [],
      };
    },
    [cacheUnit1, managedLesson],
  );

  const playBlob = useCallback(
    (blob: Blob, myId: number, clip: ActiveClip, segment?: number) => {
      return new Promise<void>((resolve, reject) => {
        const url = URL.createObjectURL(blob);
        urlsRef.current.push(url);
        const audio = new Audio(url);
        if (playbackRate !== 1) {
          audio.defaultPlaybackRate = playbackRate;
          audio.playbackRate = playbackRate;
        }
        audioRef.current = audio;
        let settled = false;
        const done = (failure?: Error) => {
          if (settled) return;
          settled = true;
          finishRef.current = null;
          audio.onended = null;
          audio.onerror = null;
          audio.ontimeupdate = null;
          if (failure) reject(failure);
          else resolve();
        };
        finishRef.current = () => done();
        audio.onended = () => done();
        audio.onerror = () => done(new Error("audio playback failed"));
        if (clip.timeline.length > 1) {
          audio.ontimeupdate = () => {
            if (myId !== runIdRef.current || audio.paused || settled) return;
            const cueIndex = verifiedGrammarCueIndex(clip.timeline, audio.currentTime);
            setActiveClip((current) => current?.index === clip.index && current.cueIndex !== cueIndex
              ? { ...current, cueIndex } : current);
          };
        }
        audio.play().then(
          () => {
            if (myId === runIdRef.current) {
              setStatus("playing");
              setActiveClip(clip);
              if (segment !== undefined) setActiveSegment(segment);
            }
          },
          (err) => done(err instanceof Error ? err : new Error("autoplay blocked")),
        );
      });
    },
    [playbackRate],
  );

  const toggle = useCallback(
    async (text: string, segments?: string[]) => {
      if (typeof window === "undefined") return;
      const audio = audioRef.current;

      if (audio && !audio.paused) {
        audio.pause();
        setStatus("paused");
        return;
      }
      if (audio && audio.paused && status === "paused") {
        const myId = runIdRef.current;
        try {
          await audio.play();
          if (myId === runIdRef.current) setStatus("playing");
        } catch {
          if (myId === runIdRef.current) setStatus("error");
        }
        return;
      }

      const clean = text.trim();
      if (!clean) return;

      runIdRef.current += 1;
      const myId = runIdRef.current;
      cleanup();
      const controller = new AbortController();
      requestRef.current = controller;
      setActiveClip(null);
      setError(null);
      setStatus("loading");

      try {
        const chunks = segments?.length
          ? segments.flatMap((segment, index) =>
              chunkScript(sanitizeForSpeech(segment)).map((text) => ({ text, segment: index })),
            )
          : chunkScript(clean).map((text) => ({ text, segment: undefined }));
        // Fetch the first chunk, then prefetch the next while the current plays.
        let pending: Promise<SpeechClip | null> | null = fetchChunk(
          chunks[0].text,
          0,
          controller.signal,
        );
        for (let i = 0; i < chunks.length; i++) {
          setStatus("loading");
          const clip = await pending!;
          if (myId !== runIdRef.current) return;
          pending =
            i + 1 < chunks.length ? fetchChunk(chunks[i + 1].text, i + 1, controller.signal) : null;
          // Observe a prefetch rejection immediately; the normal await below still reports it.
          void pending?.catch(() => {});
          if (clip) {
            await playBlob(
              clip.blob,
              myId,
              {
                cues: clip.cues,
                timeline: clip.timeline,
                cueIndex: 0,
                text: chunks[i].text,
                index: i,
                total: chunks.length,
              },
              chunks[i].segment,
            );
          }
          if (myId !== runIdRef.current) return;
        }
        if (myId !== runIdRef.current) return;
        cleanup();
        setStatus("idle");
      } catch (err) {
        if (myId !== runIdRef.current) return;
        console.error("[grammar-oral-tts] failed", err);
        cleanup();
        setError(err instanceof Error ? err.message : String(err));
        setStatus("error");
      }
    },
    [cleanup, fetchChunk, playBlob, status],
  );

  return { status, error, activeSegment, activeClip, toggle, stop };
}
