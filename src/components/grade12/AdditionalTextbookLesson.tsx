import { useState } from "react";
import { Grade11Pronunciation } from "@/components/grade11/Grade11Pronunciation";
import { Grade11RequireSignIn } from "@/components/grade11/Grade11RequireSignIn";
import { Grade11RolePlay } from "@/components/grade11/Grade11RolePlay";
import { UnitGrammarVideos } from "@/components/grade11/Grade11GrammarVideos";
import { Grade12ListeningAudio, Grade12SpeakingFollowAlong } from "./ListeningAudio";
import { ToggleReveal } from "@/components/lesson/ExerciseKit";
import { GrammarExerciseGenerator } from "@/components/lesson/GrammarExerciseGenerator";
import { GrammarScriptView } from "@/components/lesson/GrammarScriptView";
import { Button } from "@/components/ui/button";
import { additionalGrammar } from "@/data/grade12/additionalGrammar";
import { additionalRoleplay } from "@/data/grade12/additionalRoleplay";
import {
  additionalUnits,
  type AdditionalExerciseGroup,
  type AdditionalUnitNumber,
} from "@/data/grade12/additionalUnits";
import { grade12SkillTopics, type Grade12Skill } from "@/data/grade12/syllabus";
import {
  Answer,
  BurmeseTranslation,
  English,
  ReadingParagraphText,
  ReadingWorkspace,
} from "./Unit1Lesson";

function Exercise({
  group,
  skill,
  readingContext,
  practiceTitle,
}: {
  group: AdditionalExerciseGroup;
  skill: Grade12Skill;
  readingContext: string;
  practiceTitle?: string;
}) {
  const { source, translation, structure, entries, informational } = group;
  const tick = group.input === "tick" || group.input === "personal";
  const pronunciation = informational && skill === "vocabulary";
  const [checked, setChecked] = useState<number[]>([]);
  const [checklistResult, setChecklistResult] = useState("");
  const hasChecklistKey =
    skill === "listening" &&
    group.input === "tick" &&
    source.items.length > 0 &&
    source.items.every(({ answer }) => answer === "yes" || answer === "no");

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <h3 lang="en" className={source.instruction === "Pre-reading" ? "sr-only" : "font-semibold"}>
        {source.instruction}
      </h3>
      <BurmeseTranslation label="Translate instructions" text={translation.instruction} />
      {entries.map((entry, position) => {
        if (entry.kind === "reference") {
          return (
            <div className="space-y-2 rounded-lg bg-muted/45 p-3" key={position}>
              <English text={entry.line.en} />
              <BurmeseTranslation label="Translate reference" text={entry.line.my} />
            </div>
          );
        }
        const {
          item: { text, choices, answer },
          index,
        } = entry;
        const sentenceStructure = structure[index];
        const vocabularyWords =
          skill === "vocabulary" && !informational
            ? [...text.matchAll(/\*\*([^*]+)\*\*/g)].map((match) => match[1])
            : [];
        if (
          skill === "vocabulary" &&
          !informational &&
          vocabularyWords.length === 0 &&
          /^[a-z][a-z -]+$/i.test(text) &&
          text.split(" ").length <= 3
        ) {
          vocabularyWords.push(text);
        }
        return (
          <div key={position} className="space-y-2 border-t pt-3">
            <div className="flex items-start gap-2">
              {tick && (
                <input
                  type="checkbox"
                  aria-label={text}
                  className="mt-1.5 size-4 shrink-0"
                  checked={hasChecklistKey ? checked.includes(index) : undefined}
                  onChange={
                    hasChecklistKey
                      ? (event) => {
                          const next = event.currentTarget.checked;
                          setChecked((selected) =>
                            next ? [...selected, index] : selected.filter((item) => item !== index),
                          );
                          setChecklistResult("");
                        }
                      : undefined
                  }
                />
              )}
              {!informational && !tick && !/^\([a-z]\)/i.test(text) && (
                <span className="shrink-0 text-muted-foreground">{index + 1}.</span>
              )}
              <English text={text} />
              {pronunciation && <Grade11Pronunciation text={text} />}
              {vocabularyWords.map((word) => (
                <Grade11Pronunciation key={word} text={word} />
              ))}
            </div>
            {pronunciation ? (
              <>
                <p lang="my" className="text-sm text-muted-foreground">
                  {translation.items[index]}
                </p>
                {sentenceStructure && <English text={sentenceStructure} />}
                {choices?.[0] && <BurmeseTranslation label="Translate example" text={choices[0]} />}
              </>
            ) : (
              <>
                <BurmeseTranslation label="Translate question" text={translation.items[index]} />
                {skill === "reading" && sentenceStructure && (
                  <ToggleReveal
                    label="Sentence Structure"
                    hiddenLabel="Hide sentence structure"
                    tone="primary"
                  >
                    <p lang="my">{sentenceStructure}</p>
                  </ToggleReveal>
                )}
              </>
            )}
            {!informational && group.input !== "tick" && (
              <Answer
                prompt={tick ? `Correction: ${text}` : text}
                choices={choices}
                expected={answer}
                subjective={Boolean(sentenceStructure) || (!answer && skill !== "listening")}
                review={
                  sentenceStructure && skill === "reading"
                    ? {
                        instructions: source.instruction,
                        context: readingContext,
                      }
                    : undefined
                }
              />
            )}
          </div>
        );
      })}
      {hasChecklistKey && (
        <div className="space-y-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={checked.length === 0}
            onClick={() => {
              const matches = source.items.every(
                ({ answer }, index) => checked.includes(index) === (answer === "yes"),
              );
              setChecklistResult(
                matches
                  ? "Matches the suggested selections."
                  : "Listen again and review your selections.",
              );
            }}
          >
            Check selections
          </Button>
          {checklistResult && (
            <p role="status" className="text-sm">
              {checklistResult}
            </p>
          )}
        </div>
      )}
      {!informational && source.items.length === 0 && (
        <Answer prompt={source.instruction} subjective />
      )}
      {practiceTitle && (
        <GrammarExerciseGenerator
          grade={12}
          title={practiceTitle}
          instructions={source.instruction}
          reference={group.reference.map(({ en }) => en).join("\n")}
          samples={source.items}
        />
      )}
    </section>
  );
}

export function AdditionalTextbookLesson({
  unit,
  skill,
}: {
  unit: AdditionalUnitNumber;
  skill: Grade12Skill;
}) {
  const [speakingMode, setSpeakingMode] = useState<"lesson" | "shadowing" | "ai">("lesson");
  const data = additionalUnits[unit];
  const { pages, groups } = data.sections[skill];
  const speaking = skill === "speaking";
  const readingContext = skill === "reading" ? data.reading.join("\n\n") : "";
  const exercises = groups.map((group, index) => (
    <Exercise
      key={group.source.instruction}
      group={group}
      skill={skill}
      readingContext={readingContext}
      practiceTitle={
        skill === "grammar" && !group.informational
          ? `Grade 12 Unit ${unit} Grammar ${index + 1}`
          : undefined
      }
    />
  ));
  const shadowing = data.shadowing.map((line, index) => ({
    ...line,
    id: `g12-u${unit}-shadow-${index + 1}`,
    page: Number(data.sections.speaking.pages.split("–")[0]),
  }));
  const modes = [
    { value: "lesson", label: "သင်ခန်းစာ" },
    ...(shadowing.length > 0 ? [{ value: "shadowing", label: "လိုက်ဆို" } as const] : []),
    { value: "ai", label: "Practise with AI" },
  ] as const;
  return (
    <article
      className={skill === "reading" ? undefined : "space-y-3 rounded-xl border bg-card p-3 sm:p-4"}
    >
      {skill !== "reading" && (
        <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="font-semibold">{grade12SkillTopics[unit][skill]}</h2>
          <p className="text-xs text-muted-foreground">Textbook pages {pages}</p>
        </header>
      )}
      {skill === "listening" && <Grade12ListeningAudio unit={unit} />}
      {skill === "grammar" && (
        <>
          <GrammarScriptView grammar={additionalGrammar[unit]} />
          <UnitGrammarVideos videos={[]} showPending />
        </>
      )}
      {speaking && (
        <nav className="flex flex-wrap gap-2" aria-label={`Grade 12 Unit ${unit} speaking modes`}>
          {modes.map(({ value, label }) => (
            <Button
              key={value}
              type="button"
              variant={speakingMode === value ? "default" : "outline"}
              aria-pressed={speakingMode === value}
              onClick={() => setSpeakingMode(value)}
            >
              {label}
            </Button>
          ))}
        </nav>
      )}
      {speaking && speakingMode === "ai" && (
        <Grade11RequireSignIn>
          <Grade11RolePlay unit={unit} exercise={additionalRoleplay[unit].id} />
        </Grade11RequireSignIn>
      )}
      {speaking && speakingMode === "lesson" && <Grade12ListeningAudio unit={unit} reference />}
      {speaking && speakingMode === "shadowing" && (
        <Grade12SpeakingFollowAlong key={unit} unit={unit} textbookLines={shadowing} />
      )}
      {skill === "reading" ? (
        <ReadingWorkspace
          pages={pages}
          preReading={exercises[0]}
          passage={
            <>
              {data.passage.map(({ en, my, heading }, index) => (
                <section
                  key={index}
                  aria-label={heading ? undefined : `Reading paragraph ${index + 1}`}
                  className="space-y-2 rounded-xl border p-4"
                >
                  {heading ? (
                    <>
                      <h3 lang="en" className="font-semibold">
                        {en}
                      </h3>
                      <BurmeseTranslation text={my} />
                    </>
                  ) : (
                    <ReadingParagraphText unit={unit} paragraph={index + 1} text={en} my={my} />
                  )}
                </section>
              ))}
            </>
          }
          exercises={exercises.slice(1)}
        />
      ) : (
        speakingMode === "lesson" && <div className="space-y-4">{exercises}</div>
      )}
      {unit === 7 && speaking && speakingMode === "lesson" && (
        <details className="space-y-3 rounded-xl border p-4">
          <summary className="cursor-pointer font-semibold">Textbook dialogue · Exercise A</summary>
          {data.shadowing.map(({ en, my }) => (
            <div className="space-y-1 border-t pt-2" key={en}>
              <English text={en} />
              <BurmeseTranslation text={my} />
            </div>
          ))}
        </details>
      )}
    </article>
  );
}
