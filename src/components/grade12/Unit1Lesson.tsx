import { GrammarExerciseGenerator } from "@/components/lesson/GrammarExerciseGenerator";
import { GrammarScriptView } from "@/components/lesson/GrammarScriptView";
import { UnitGrammarVideos } from "@/components/grade11/Grade11GrammarVideos";
import { unit1Grammar } from "@/data/grade12/unit1-grammar";
import grammarVideos from "@/data/grade12/grammarVideos.json";
import { Grade11Pronunciation } from "@/components/grade11/Grade11Pronunciation";
import { ToggleReveal } from "@/components/lesson/ExerciseKit";
import {
  grammarInstructionsMy,
  grammarSentencesMy,
  peopleMy,
  mannersMy,
  discussionMy,
  matchPartsMy,
  questionStructuresMy,
  readingInstructionsMy,
  readingQuestionsMy,
  vocabularyMy,
  vocabularySentencesMy,
} from "@/data/grade12/unit1-study-support";
import { Fragment, createContext, useContext, useId, useState, type ReactNode } from "react";
import { Languages } from "lucide-react";
import { Grade11AIReview } from "@/components/grade11/Grade11AIReview";
import core from "@/data/grade12/unit1-core.json";
import { compounds } from "@/data/grade12/unit1-reference";
import { Button } from "@/components/ui/button";
import { isAnswerMatch } from "@/lib/answerMatch";
import {
  getReadingPhraseTranslation,
  type ReadingPhrase,
} from "@/data/grade12/reading-phrase-translations";
import { unit1Sections } from "@/data/grade12/unit1";
import {
  matchAnswers,
  sampleReply,
  matchColumns,
  readingTranslation,
  unit1Keys,
} from "@/data/grade12/unit1-support";

type Section = (typeof unit1Sections)[number];
type Exercise = { key: string; instruction: string; lines: string[] };

export function Answer({
  prompt,
  expected,
  subjective = false,
  choices,
  review,
  vocabularyAnswer = false,
}: {
  prompt: string;
  expected?: string;
  subjective?: boolean;
  choices?: readonly string[];
  vocabularyAnswer?: boolean;
  review?: { instructions: string; context: string };
}) {
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState("");
  const [reveal, setReveal] = useState(false);
  return (
    <div className="space-y-2">
      {choices ? (
        <select
          aria-label={prompt}
          className="w-full rounded-lg border bg-background p-2 text-sm"
          value={answer}
          onChange={(e) => {
            setAnswer(e.target.value);
            setFeedback("");
          }}
        >
          <option value="">Choose an answer</option>
          {choices.map((choice) => (
            <option key={choice}>{choice}</option>
          ))}
        </select>
      ) : subjective ? (
        <textarea
          aria-label={prompt}
          rows={3}
          className="w-full rounded-lg border bg-background p-2 text-sm"
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
        />
      ) : (
        <input
          aria-label={prompt}
          className="w-full rounded-lg border bg-background p-2 text-sm"
          value={answer}
          onChange={(e) => {
            setAnswer(e.target.value);
            setFeedback("");
          }}
        />
      )}
      {expected && (
        <div className="flex flex-wrap gap-2">
          {!subjective && (
            <Button
              size="sm"
              variant="outline"
              disabled={!answer.trim()}
              onClick={() =>
                setFeedback(
                  isAnswerMatch(answer.trim(), expected)
                    ? "Matches the suggested answer."
                    : "Try again or compare with the suggested answer.",
                )
              }
            >
              Check Answer
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setReveal(!reveal)}>
            {reveal ? "Hide answer" : "Reveal answer"}
          </Button>
        </div>
      )}
      {review && (
        <Grade11AIReview grade={12} question={prompt} answer={answer} {...review} compact />
      )}
      {feedback && (
        <p role="status" className="text-sm">
          {feedback}
        </p>
      )}
      {reveal && (
        <div className="rounded-lg bg-primary/10 p-3 text-sm">
          <strong>Suggested answer:</strong>{" "}
          {vocabularyAnswer && expected ? <VocabularyWord word={expected} /> : expected}
        </div>
      )}
    </div>
  );
}

export function English({ text }: { text: string }) {
  return (
    <div lang="en" className="whitespace-pre-wrap break-words leading-relaxed">
      {text
        .split(/(\*\*[^*]+\*\*|<u>[^<]+<\/u>)/)
        .map((part, index) =>
          part.startsWith("**") ? (
            <strong key={index}>{part.slice(2, -2)}</strong>
          ) : part.startsWith("<u>") ? (
            <u key={index}>{part.slice(3, -4)}</u>
          ) : (
            part
          ),
        )}
    </div>
  );
}

type PassageTranslation = { shown: boolean };
const ReadingTranslation = createContext<PassageTranslation | null>(null);

const readingTranslationButton =
  "min-h-8 gap-1.5 rounded-md px-2.5 text-xs aria-pressed:border-primary/40 aria-pressed:bg-primary/10 aria-pressed:text-primary aria-expanded:border-primary/40 aria-expanded:bg-primary/10 aria-expanded:text-primary";

export function BurmeseTranslation({
  text,
  label = "မြန်မာဘာသာပြန်",
  shown,
}: {
  text: string;
  label?: string;
  shown?: boolean;
}) {
  const pane = useContext(ReadingTranslation);
  const visible = shown ?? pane?.shown;
  if (visible !== undefined) {
    return visible && text ? (
      <p
        lang="my"
        className="mt-1.5 whitespace-pre-line border-s-2 border-primary/30 ps-3 text-sm leading-relaxed text-muted-foreground"
      >
        {text}
      </p>
    ) : null;
  }
  return (
    <ToggleReveal label={label} hiddenLabel="ဘာသာပြန် ပိတ်ရန်">
      <p lang="my" className="whitespace-pre-line">
        {text}
      </p>
    </ToggleReveal>
  );
}

function AnnotatedReadingPhrase({ en, my, pronunciation }: ReadingPhrase) {
  const wordEnd = pronunciation ? en.indexOf(pronunciation.word) + pronunciation.word.length : 0;

  return (
    <span className="inline-grid max-w-full align-bottom gap-y-0.5 py-1">
      <strong lang="en" className="row-start-2 min-w-0 wrap-anywhere font-semibold text-foreground">
        {pronunciation ? (
          <>
            {en.slice(0, wordEnd)}{" "}
            <span lang="my" className="text-xs font-medium text-rose-800 dark:text-rose-300">
              {pronunciation.my}
            </span>
            {en.slice(wordEnd)}
          </>
        ) : (
          en
        )}
      </strong>
      <span
        lang="my"
        className="row-start-1 min-w-0 wrap-anywhere text-xs leading-relaxed text-sky-800 dark:text-sky-300"
      >
        {my}
      </span>
    </span>
  );
}

export function ReadingParagraphText({
  unit,
  paragraph,
  text,
  my,
}: {
  unit: number;
  paragraph: number;
  text: string;
  my?: string;
}) {
  const groups = getReadingPhraseTranslation(unit, paragraph);
  const hasLocalTranslation = unit === 1 && paragraph === 1;
  const pane = useContext(ReadingTranslation);
  const [translation, setTranslation] = useState<{
    pane: PassageTranslation | null;
    shown: boolean;
  }>();
  // A passage-wide toggle replaces the local preference for this paragraph.
  const translationShown =
    translation && translation.pane === pane ? translation.shown : (pane?.shown ?? false);
  const [phrasesShown, setPhrasesShown] = useState(false);
  const phrasesId = useId();
  const translationId = useId();

  return (
    <>
      {groups && (
        <div className="flex flex-wrap items-center gap-2">
          {hasLocalTranslation && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Myanmar translation for Paragraph 1"
              aria-pressed={translationShown}
              aria-controls={translationId}
              className={readingTranslationButton}
              onClick={() => setTranslation({ pane, shown: !translationShown })}
            >
              <Languages aria-hidden="true" className="size-4" />
              <span lang="my">မြန်မာဘာသာပြန်</span>
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={phrasesShown}
            aria-controls={phrasesId}
            className={readingTranslationButton}
            onClick={() => setPhrasesShown((shown) => !shown)}
          >
            Phrase by Phrase
          </Button>
        </div>
      )}
      {(unit !== 1 || !phrasesShown) && <English text={text} />}
      {groups && (
        <div id={phrasesId} hidden={!phrasesShown}>
          {phrasesShown && (
            <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
              {groups.map((group, groupIndex) => (
                <p key={groupIndex} className="text-[15px] leading-relaxed">
                  {group.flat().map((phrase, index) => (
                    <Fragment key={index}>
                      {index > 0 && " "}
                      <AnnotatedReadingPhrase {...phrase} />
                    </Fragment>
                  ))}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
      {my &&
        (hasLocalTranslation ? (
          <div id={translationId} hidden={!translationShown}>
            <BurmeseTranslation text={my} shown={translationShown} />
          </div>
        ) : (
          <BurmeseTranslation text={my} />
        ))}
    </>
  );
}

function Reading() {
  return (
    <div className="space-y-4">
      {core.paragraphs.map((block, index) => (
        <section
          key={block}
          aria-label={`Paragraph ${index + 1}`}
          className="space-y-2 rounded-xl border p-4"
        >
          <p className="text-sm font-medium text-muted-foreground">Paragraph {index + 1}</p>
          <ReadingParagraphText
            unit={1}
            paragraph={index + 1}
            text={block}
            my={readingTranslation[index]}
          />
        </section>
      ))}
    </div>
  );
}

function VocabularyWord({ word }: { word: string }) {
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-2">
        <span lang="en" className="font-medium">
          {word}
        </span>
        <Grade11Pronunciation text={word} />
      </div>
      <p lang="my" className="text-sm text-muted-foreground">
        {vocabularyMy[word] ?? matchPartsMy[word]}
      </p>
    </div>
  );
}

function extractExercises(section: Extract<Section, { text: string }>): {
  introduction: string;
  exercises: Exercise[];
} {
  const parts = ("\n" + section.text).split(/\n(?=[A-E]\. )/);
  return {
    introduction: parts.shift() ?? "",
    exercises: parts.map((part) => {
      const [instruction, ...lines] = part.trim().split("\n");
      return { key: instruction[0], instruction, lines };
    }),
  };
}

function ExerciseCard({ section, exercise }: { section: Section; exercise: Exercise }) {
  return (
    <section className="space-y-3 rounded-xl border p-4">
      <h3 className="font-semibold">{exercise.instruction}</h3>
      <English text={exercise.lines.join("\n").trim()} />
      <Answer
        prompt={exercise.instruction}
        expected={section.id === "writing" && exercise.key === "B" ? sampleReply : undefined}
        subjective
      />
    </section>
  );
}

function PreReading() {
  return (
    <div className="space-y-6 p-3">
      {[
        {
          instruction:
            "1. How polite do you think you should be to these people? Tick (✓) your answers. Then compare your answers with a partner.",
          items: core.people,
          translations: peopleMy,
          choices: ["A little polite", "Polite", "Very polite"],
        },
        {
          instruction:
            "2. Read the following manners. Decide whether each manner is good or bad. Mark (✓) your answers. Then compare your answers with a partner.",
          items: core.manners,
          translations: mannersMy,
          choices: ["Good", "Bad"],
        },
      ].map(({ instruction, items, translations, choices }) => (
        <fieldset key={instruction} className="space-y-2">
          <legend className="mb-2 font-medium">{instruction}</legend>
          {items.map((item, index) => (
            <div key={item}>
              <label
                className="grid items-center gap-2 rounded-lg bg-muted/40 p-2 sm:grid-cols-[1fr_10rem]"
                key={item}
              >
                <span>{item}</span>
                <select className="rounded-md border bg-background p-2 text-sm" defaultValue="">
                  <option value="">Choose</option>
                  {choices.map((choice) => (
                    <option key={choice}>{choice}</option>
                  ))}
                </select>
              </label>
              <BurmeseTranslation text={translations[index]} />
            </div>
          ))}
        </fieldset>
      ))}
      <div className="space-y-3">
        <p className="font-medium">3. Answer the following questions.</p>
        <ol className="list-[lower-alpha] space-y-3 pl-5">
          {core.discussion.map((prompt, index) => (
            <li key={prompt}>
              <p>{prompt}</p>
              <BurmeseTranslation label="Translate question" text={discussionMy[index]} />
              <Answer prompt={prompt} subjective />
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function VocabularyReference() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {compounds.map(({ title, description, note, examples }) => (
        <article key={title} className="space-y-3 rounded-xl border p-4">
          <h2 className="font-semibold">{title}</h2>
          <p>{description}</p>
          {note && <p>{note}</p>}
          <dl className="space-y-2">
            {examples.map(([word, pattern]) => (
              <div className="rounded-lg bg-muted/50 p-2" key={word}>
                <dt>
                  <VocabularyWord word={word} />
                </dt>
                <dd className="text-sm text-muted-foreground">{pattern}</dd>
              </div>
            ))}
          </dl>
        </article>
      ))}
    </div>
  );
}

function Matching() {
  const choices = matchColumns[1].map(
    (word, index) => `${String.fromCharCode(97 + index)}) ${word}`,
  );
  return (
    <>
      <p className="font-medium">Column B</p>
      <ul className="grid grid-cols-2 gap-1 rounded-lg bg-muted/50 p-3 sm:grid-cols-3">
        {choices.map((choice, index) => (
          <li key={choice}>
            <span>({String.fromCharCode(97 + index)})</span>{" "}
            <VocabularyWord word={matchColumns[1][index]} />
          </li>
        ))}
      </ul>
      <p className="font-medium">Column A</p>
      <ol className="list-decimal space-y-3 pl-5">
        {matchColumns[0].map((word, i) => (
          <li key={word}>
            <VocabularyWord word={word} />
            <Answer
              prompt={`Match ${word}`}
              choices={choices}
              expected={choices[matchAnswers[i].charCodeAt(0) - 97]}
            />
          </li>
        ))}
      </ol>
    </>
  );
}

function CompoundPractice() {
  return (
    <div className="grid grid-cols-2 gap-3">
      {[
        ["Compound nouns", "science fiction"],
        ["Compound adjectives", "kind-hearted"],
      ].map(([title, example]) => (
        <fieldset key={title} className="space-y-2">
          <legend className="mb-2 font-medium">{title}</legend>
          <div className="rounded-lg bg-muted/50 p-2">
            <VocabularyWord word={example} />
          </div>
          {[2, 3, 4, 5].map((number) => (
            <Answer key={number} prompt={`${title} ${number}`} />
          ))}
        </fieldset>
      ))}
    </div>
  );
}

type CoreSkill = "reading" | "vocabulary" | "grammar";

export function ReadingPane({
  title,
  pages,
  scroll = true,
  children,
}: {
  title: string;
  pages?: string;
  scroll?: boolean;
  children: ReactNode;
}) {
  const [translation, setTranslation] = useState<PassageTranslation>({ shown: false });
  const titleId = useId();
  const bodyId = useId();
  return (
    <section aria-labelledby={titleId} className="min-w-0 rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b px-3 py-2">
        <div className="flex flex-col items-baseline gap-x-2 sm:flex-row">
          <h2 id={titleId} className="font-semibold">
            {title}
          </h2>
          {pages && <span className="text-xs text-muted-foreground">Textbook pp. {pages}</span>}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={readingTranslationButton}
          aria-label={`Myanmar translation for ${title}`}
          aria-pressed={translation.shown}
          aria-controls={bodyId}
          onClick={() => setTranslation(({ shown }) => ({ shown: !shown }))}
        >
          <Languages aria-hidden="true" className="size-4" />
          မြန်မာဘာသာပြန်
        </Button>
      </div>
      <div
        id={bodyId}
        tabIndex={0}
        aria-labelledby={titleId}
        role="group"
        className={`min-w-0 space-y-3 p-2 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-primary lg:p-3 ${scroll ? "lg:max-h-[calc(100dvh_-_12rem_-_env(safe-area-inset-top))] lg:overflow-y-auto lg:[scrollbar-gutter:stable]" : ""}`}
      >
        <ReadingTranslation.Provider value={translation}>{children}</ReadingTranslation.Provider>
      </div>
    </section>
  );
}

export function ReadingWorkspace({
  passage,
  preReading,
  exercises,
  pages,
}: {
  passage: ReactNode;
  preReading: ReactNode;
  exercises: ReactNode;
  pages: string;
}) {
  return (
    <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
      <ReadingPane title="Reading passage" pages={pages}>
        {passage}
      </ReadingPane>
      <ReadingPane title="Comprehension">
        <details className="rounded-lg border bg-muted/30">
          <summary className="cursor-pointer px-3 py-2 text-sm font-semibold">Pre-reading</summary>
          {preReading}
        </details>
        {exercises}
      </ReadingPane>
    </div>
  );
}

function CoreLesson({ skill, pages }: { skill: CoreSkill; pages: string }) {
  if (skill === "reading") {
    return (
      <ReadingWorkspace
        pages={pages}
        passage={<Reading />}
        preReading={<PreReading />}
        exercises={<CoreExercises skill="reading" />}
      />
    );
  }

  return (
    <>
      {skill === "vocabulary" ? (
        <VocabularyReference />
      ) : (
        <>
          <GrammarScriptView grammar={unit1Grammar} />
          <UnitGrammarVideos videos={grammarVideos["1"]} showPending />
        </>
      )}
      <CoreExercises skill={skill} />
    </>
  );
}

function CoreExercises({ skill }: { skill: CoreSkill }) {
  return (
    <>
      {core[skill].map(({ instruction, questions }) => {
        const key = instruction[0];
        const answers = unit1Keys[`${skill}:${key}`];
        const comprehension = skill === "reading" && key === "C";
        return (
          <section key={instruction} className="space-y-3 rounded-xl border p-4">
            <h3 className="font-semibold">{instruction}</h3>
            {skill === "reading" && (
              <BurmeseTranslation
                label="Translate instructions"
                text={readingInstructionsMy[key as keyof typeof readingInstructionsMy]}
              />
            )}
            {skill === "grammar" && grammarInstructionsMy[key] && (
              <BurmeseTranslation
                label="Translate instructions"
                text={grammarInstructionsMy[key]}
              />
            )}
            {skill === "vocabulary" && key === "A" && <Matching />}
            {skill === "vocabulary" && key === "C" && <CompoundPractice />}
            {skill === "grammar" && key === "B" && (
              <ol className="list-decimal space-y-3 pl-5">
                {[1, 2, 3, 4, 5, 6].map((number) => (
                  <li key={number}>
                    <Answer prompt={`Sentence ${number}`} />
                  </li>
                ))}
              </ol>
            )}
            {questions.length > 0 && (
              <ol className="list-decimal space-y-3 pl-5">
                {questions.map((prompt, index) => (
                  <li className="space-y-2 border-t pt-3" key={prompt}>
                    <English text={prompt} />
                    {skill === "reading" && (
                      <BurmeseTranslation
                        label="Translate question"
                        text={readingQuestionsMy[key as keyof typeof readingQuestionsMy][index]}
                      />
                    )}
                    {skill === "vocabulary" && (
                      <BurmeseTranslation
                        label="Translate sentence"
                        text={vocabularySentencesMy[index]}
                      />
                    )}
                    {skill === "grammar" && (
                      <BurmeseTranslation
                        label="Translate sentence"
                        text={grammarSentencesMy[index]}
                      />
                    )}
                    {comprehension && (
                      <ToggleReveal
                        label="Sentence Structure"
                        hiddenLabel="Hide sentence structure"
                        tone="primary"
                      >
                        <p lang="my">{questionStructuresMy[index]}</p>
                      </ToggleReveal>
                    )}
                    <Answer
                      vocabularyAnswer={skill === "vocabulary"}
                      prompt={prompt}
                      expected={answers?.[index]}
                      subjective={comprehension}
                      choices={skill === "grammar" ? ["must", "can", "should"] : undefined}
                      review={
                        comprehension
                          ? {
                              instructions: instruction,
                              context: core.paragraphs.join("\n\n"),
                            }
                          : undefined
                      }
                    />
                  </li>
                ))}
              </ol>
            )}
            {skill === "grammar" && (
              <GrammarExerciseGenerator
                grade={12}
                title={`Grade 12 Unit 1 Grammar ${key}`}
                instructions={instruction}
                samples={questions.map((text, index) => ({ text, answer: answers?.[index] }))}
              />
            )}
          </section>
        );
      })}
    </>
  );
}

export function Unit1Lesson({ section }: { section: Section }) {
  const legacy = "text" in section ? extractExercises(section) : null;
  return (
    <div className="space-y-4" key={section.id}>
      {section.id !== "reading" && (
        <p className="text-xs text-muted-foreground">Textbook pages {section.pages}</p>
      )}
      {"text" in section ? (
        <>
          {legacy?.introduction.trim() && <English text={legacy.introduction} />}
          {legacy?.exercises.map((exercise) => (
            <ExerciseCard key={exercise.key} section={section} exercise={exercise} />
          ))}
        </>
      ) : (
        <CoreLesson skill={section.id} pages={section.pages} />
      )}
    </div>
  );
}
