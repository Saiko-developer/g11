import { additionalGrammar } from "@/data/grade12/additionalGrammar";
import { additionalUnits, isAdditionalUnit } from "@/data/grade12/additionalUnits";
import {
  grade12SkillTopics,
  grade12Skills,
  grade12Units,
  type Grade12Skill,
} from "@/data/grade12/syllabus";
import {
  textbookUnits,
  textbookUnitNumbers,
  type TextbookUnitNumber,
} from "@/data/grade12/textbookUnits";
import { unit2ReadingMy } from "@/data/grade12/unit2";
import { unit2ExercisesMy } from "@/data/grade12/unit2-exercises-my";
import { unit2Grammar } from "@/data/grade12/unit2-grammar";
import { unit3ReadingMy } from "@/data/grade12/unit3";
import { unit3ExercisesMy } from "@/data/grade12/unit3-exercises-my";
import { unit3Grammar } from "@/data/grade12/unit3-grammar";
import { unit4ExercisesMy } from "@/data/grade12/unit4";
import { unit4ReadingMy } from "@/data/grade12/unit4-reading-my";
import { unit4Grammar } from "@/data/grade12/unit4-grammar";
import captions from "@/data/grade12/listeningCaptions.json";
import { chunkScript } from "@/lib/grammarSpeechChunks";
import { sanitizeForSpeech } from "@/lib/sanitizeSpeech";
import type { ReadingLesson, ReadingSegment } from "@/lib/classroom/types";

function material(unit: TextbookUnitNumber, skill: Grade12Skill) {
  const textbook = textbookUnits[unit];
  const extra = isAdditionalUnit(unit) ? additionalUnits[unit] : undefined;
  const translations =
    unit === 2
      ? unit2ExercisesMy
      : unit === 3
        ? unit3ExercisesMy
        : unit === 4
          ? unit4ExercisesMy
          : undefined;
  const reading =
    skill === "reading"
      ? textbook.reading.map((en, i) => ({
          en,
          my:
            extra?.passage[i]?.my ??
            (unit === 2 ? unit2ReadingMy[i] : unit === 3 ? unit3ReadingMy[i] : unit4ReadingMy[i]) ??
            "",
        }))
      : [];
  const exercises = textbook.exercises[skill].map((exercise, index) => ({
    ...exercise,
    translation:
      translations?.[skill][index] ??
      (extra?.sections[skill].groups[index] && {
        ...extra.sections[skill].groups[index].translation,
        reference: extra.sections[skill].groups[index].reference.map(({ my }) => my).join("\n"),
      }),
  }));
  return {
    reading,
    exercises,
    references:
      (textbook.references as Partial<Record<Grade12Skill, readonly string[]>>)[skill] ?? [],
  };
}

export function grade12ClassroomSource(unit: TextbookUnitNumber, skill: Grade12Skill) {
  return {
    ...material(unit, skill),
    ...(skill === "listening" && {
      transcript: captions[unit]?.cues.map(({ en, my }) => ({ en, my })),
    }),
  };
}

const grammarByUnit = { 2: unit2Grammar, 3: unit3Grammar, 4: unit4Grammar, ...additionalGrammar };

const guidance: Record<Grade12Skill, string> = {
  reading: "ဒီစာပိုဒ်ရဲ့ အဓိကအချက်ကို ရှာကြည့်ပါ။ အဖြေကို ရှေ့နောက်စာကြောင်းနဲ့ တိုက်စစ်ရအောင်။",
  vocabulary:
    "စကားလုံးရဲ့ ပုံစံနဲ့ ဝါကျထဲက အသုံးကို အတူကြည့်ပါ။ ကိုယ့်ဥပမာတစ်ကြောင်းနဲ့ စမ်းသုံးကြည့်ပါ။",
  grammar: "ပုံသေနည်းကို ဝါကျထဲမှာ ဘယ်လိုသုံးထားလဲ ကြည့်ပါ။",
  listening:
    "မူရင်းအသံကို နားထောင်ပြီး အဓိကအချက်ကို အရင်ဖမ်းပါ။ ပြီးမှ အဖြေထောက်ခံတဲ့ စကားလုံးကို ပြန်နားထောင်ပါ။",
  speaking:
    "စကားပြောမယ့် အခြေအနေကို စဉ်းစားပြီး အသံထွက် ဖတ်ကြည့်ပါ။ ပြီးရင် အဖော်နဲ့ အလှည့်ကျ ပြောကြည့်ပါ။",
  writing: "ရေးမယ့် အကြောင်းအရာနဲ့ ဖတ်မယ့်သူကို အရင်စဉ်းစားပါ။ အချက်တွေ စီပြီး ဥပမာနဲ့ ရှင်းပြပါ။",
};

function buildLesson(unit: TextbookUnitNumber, skill: Grade12Skill): ReadingLesson {
  const id = `g12-u${unit}-${skill}`;
  const title = grade12Units[unit - 1].title;
  const topic = grade12SkillTopics[unit][skill];
  const { reading, exercises, references } = material(unit, skill);
  const segments: ReadingSegment[] = [];
  function add(
    key: string,
    english: string,
    translation: string,
    explanation: string,
    reasoning: string,
    notes?: string[],
  ) {
    if (!english.trim()) return;
    segments.push({
      id: key,
      paragraph: segments.length,
      source: topic,
      english,
      translation,
      explanation,
      reasoning,
      notes,
    });
  }

  const grammar = grammarByUnit[unit];
  if (skill === "grammar") {
    for (const section of grammar.sections) {
      add(
        section.id,
        section.titleEn,
        section.titleMy ?? section.oral.note.ideaMy,
        section.oral.note.ideaMy,
        section.oral.note.formula,
        [section.oral.note.formula],
      );
    }
  } else {
    if (skill === "listening") {
      add(
        "original-audio",
        topic,
        "မူရင်းအသံကို နားထောင်ရမယ့် အပိုင်းပါ။",
        guidance.listening,
        "မေးခွန်းကို အရင်ဖတ်ပြီးမှ နားထောင်ပါ။ လိုရင် အသံကို ပြန်ဖွင့်ပါ။",
      );
    }
    reading.forEach(({ en, my }, index) =>
      add(
        `paragraph-${index + 1}`,
        en,
        my || "ဒီစာပိုဒ်ရဲ့ အဓိပ္ပာယ်ကို ရှေ့နောက်စာကြောင်းနဲ့ တွဲကြည့်ပါ။",
        guidance.reading,
        "ကိုယ့်စကားနဲ့ အနှစ်ချုပ်ပြီး စာပိုဒ်ထဲက သက်သေတစ်ခု ရွေးကြည့်ပါ။",
      ),
    );
    references.forEach((reference, i) =>
      add(
        `reference-${i + 1}`,
        reference,
        guidance[skill],
        guidance[skill],
        "ဒီနမူနာကို လေ့ကျင့်ခန်းနဲ့ တွဲကြည့်ပါ။",
      ),
    );
    exercises.forEach((exercise, i) => {
      add(
        `exercise-${i + 1}`,
        [exercise.instruction, exercise.reference].filter(Boolean).join("\n"),
        [exercise.translation?.instruction, exercise.translation?.reference]
          .filter(Boolean)
          .join("\n") || guidance[skill],
        guidance[skill],
        "ညွှန်ကြားချက်ကို အရင်ဖတ်ပြီး ဥပမာကို သတိထားကြည့်ပါ။",
      );
      exercise.items.forEach((item, j) => {
        add(
          `exercise-${i + 1}-item-${j + 1}`,
          item.text,
          exercise.translation?.items[j] || "မေးခွန်းကို ဖတ်ပြီး ဘာကို ဖြေရမလဲ စဉ်းစားပါ။",
          guidance[skill],
          item.answer
            ? `နမူနာအဖြေက ${item.answer} ပါ။ ကိုယ့်အဖြေနဲ့ တိုက်ကြည့်ပါ။`
            : "ကိုယ့်အဖြေကို အကြောင်းပြချက် ဒါမှမဟုတ် ဥပမာနဲ့ ပြည့်စုံအောင် ဖြေကြည့်ပါ။",
          item.choices?.length ? [...item.choices] : undefined,
        );
      });
    });
  }

  return {
    id,
    grade: 12,
    unit,
    title,
    review: "draft",
    version: `g12-u${unit}-teaching-v1`,
    teachingRevision: `g12-u${unit}-draft-v1`,
    ...(skill !== "reading" && { section: skill }),
    segments,
    ...(skill === "grammar" && {
      existingAudio: grammar.sections.flatMap((section, segmentIndex) =>
        chunkScript(sanitizeForSpeech(section.oral.scriptMy)).map((text, index) => ({
          segmentIndex,
          lessonId: section.id,
          index,
          text,
        })),
      ),
    }),
    questions: exercises
      .flatMap((exercise) => exercise.items.filter((item) => item.answer))
      .map((item, index) => ({ id: `q${index + 1}`, question: item.text, answer: item.answer! })),
  };
}

export const grade12AdditionalClassrooms = Object.fromEntries(
  textbookUnitNumbers.map((unit) => [
    unit,
    Object.fromEntries(grade12Skills.map((skill) => [skill, buildLesson(unit, skill)])),
  ]),
) as Record<TextbookUnitNumber, Record<Grade12Skill, ReadingLesson>>;

export function grade12ClassroomActivities(unit: TextbookUnitNumber, skill: Grade12Skill) {
  const { exercises } = material(unit, skill);
  const prefix = {
    reading: "r",
    vocabulary: "v",
    grammar: "g",
    listening: "l",
    speaking: "s",
    writing: "w",
  }[skill];
  if (skill === "writing") {
    const exercise =
      [...exercises]
        .reverse()
        .find(({ instruction }) => /\b(writ|compos|draft)/i.test(instruction)) ?? exercises.at(-1)!;
    const task = [exercise.instruction, ...exercise.items.map(({ text }) => text)]
      .filter(Boolean)
      .join("\n");
    return [
      { id: "w1", question: `Plan your response. ${task}`, minLength: 25 },
      { id: "w2", question: task, minLength: 100 },
    ];
  }
  const items = exercises.flatMap((exercise) =>
    exercise.items.map((item) => ({ ...item, instruction: exercise.instruction })),
  );
  const chosen = (
    skill === "speaking"
      ? items.filter(({ answer }) => !answer)
      : items.filter(({ answer }) => answer)
  ).slice(-2);
  return (chosen.length ? chosen : items.slice(-2)).map((item, i) => ({
    id: prefix + (i + 1),
    question: [item.instruction, item.text].filter(Boolean).join(" "),
    ...(item.answer && { model: item.answer }),
    minLength: skill === "speaking" ? 20 : 2,
  }));
}
