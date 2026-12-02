import type { GrammarSection } from "@/data/grammar/types";

export type GrammarSupportCue = { sentence: string };

export type VerifiedGrammarCue = {
  atSeconds: number;
  title: string;
  rule: string;
  sentence?: string;
};

/** Extract examples from the script used for this clip. Keep the audio response headers bounded. */
export function grammarSupportCues(script: string): GrammarSupportCue[] {
  const cues: GrammarSupportCue[] = [];
  const seen = new Set<string>();
  const englishRun = /[A-Za-z][A-Za-z0-9’' ,;:\-–]*[.!?]?/gu;
  for (const match of script.matchAll(englishRun)) {
    const sentence = match[0].trim().replace(/^[’']|[’']$/gu, "");
    const words = sentence.match(/[A-Za-z]+(?:[’'][A-Za-z]+)?/g) ?? [];
    const hasClause =
      /^(?:I|you|he|she|we|they|it|if|there|this|that)\s/i.test(sentence) ||
      /\b(?:am|is|are|was|were|can|could|should|must|mustn[’']t|will|would|has|have|had|does|did|because)\b/i.test(
        sentence,
      );
    if (
      words.length < 4 ||
      sentence.length > 170 ||
      !/^[A-Z]/.test(sentence) ||
      !hasClause ||
      /\b(?:am|is|are|was|were|can|could|must|should|will|would)[.!?]?$/i.test(sentence) ||
      seen.has(sentence.toLowerCase())
    )
      continue;
    cues.push({ sentence });
    seen.add(sentence.toLowerCase());
    if (cues.length === 7) break;
  }
  return cues;
}

export function readGrammarSupport(header: string | null): GrammarSupportCue[] {
  if (!header) return [];
  try {
    const data: unknown = JSON.parse(decodeURIComponent(header));
    if (!Array.isArray(data)) return [];
    return data
      .filter(
        (cue): cue is GrammarSupportCue =>
          typeof cue?.sentence === "string" &&
          cue.sentence.length <= 170,
      )
      .slice(0, 7);
  } catch {
    return [];
  }
}

export function readVerifiedGrammarCues(data: unknown, duration: number): VerifiedGrammarCue[] {
  if (!Array.isArray(data) || data.length < 2 || data.length > 24 ||
      !Number.isFinite(duration) || duration <= 0) return [];
  let previous = -1;
  for (const cue of data) {
    if (!cue || typeof cue !== "object" ||
        typeof cue.atSeconds !== "number" || !Number.isFinite(cue.atSeconds) ||
        cue.atSeconds <= previous || cue.atSeconds >= duration ||
        typeof cue.title !== "string" || !cue.title.trim() || cue.title.length > 96 ||
        typeof cue.rule !== "string" || !cue.rule.trim() || cue.rule.length > 240 ||
        (cue.sentence !== undefined &&
          (typeof cue.sentence !== "string" || !cue.sentence.trim() || cue.sentence.length > 170))) return [];
    previous = cue.atSeconds;
  }
  return data[0].atSeconds === 0 ? data : [];
}

export function verifiedGrammarCueIndex(cues: VerifiedGrammarCue[], currentTime: number) {
  let current = 0;
  for (const [index, cue] of cues.entries()) {
    if (cue.atSeconds > currentTime) break;
    current = index;
  }
  return current;
}

export function readVerifiedGrammarHeader(header: string | null) {
  if (!header || header.length > 6000) return [];
  try {
    const { duration, cues } = JSON.parse(decodeURIComponent(header));
    return readVerifiedGrammarCues(cues, duration);
  } catch {
    return [];
  }
}

// Each note uses a phrase already present in the narration. A clip keeps one
// note throughout playback unless the recording has independently timed cues.
const appositionNotes = [
  {
    anchor: "ကိုယ်တိုင် စစ်ချင်ရင်",
    title: "ကော်မာကြားက စကားစုကို ဖယ်ပြီး စစ်ပါ",
    rule: "ရှင်းလင်းစုကို ဖယ်ကြည့်ပါ။ ကျန်နေတဲ့ ပင်မဝါကျက သူ့ဘာသာ ပြည့်စုံရပါမယ်။",
    sentence: "Bagan has many pagodas.",
  },
  {
    anchor: "ကော်မာက အမြဲ",
    title: "ကော်မာနှစ်လုံးနဲ့ ကြိယာကို စစ်ပါ",
    rule: "ရှင်းလင်းစုကို ကော်မာနှစ်လုံးကြားမှာ ထားပါ။ ကြိယာက အဓိကနာမ်နဲ့ ကိုက်ညီရပါမယ်။",
    sentence: "Bagan, an ancient capital of Myanmar, has many pagodas.",
  },
  {
    anchor: "အခြေခံဝါကျအဖြစ်",
    title: "အဓိကဝါကျကို ထားပြီး ထပ်နေတဲ့ နာမ်ကို ဖြုတ်ပါ",
    rule: "ပုဂံမှာ ဘုရားများကြောင်းကို ပင်မဝါကျအဖြစ်ထားပြီး ရှေးဟောင်းမြို့တော်ဆိုတဲ့ နာမ်စုကို ပုဂံနောက်မှာ ထည့်ပါ။",
    sentence: "Bagan has many pagodas.",
  },
  {
    anchor: "နှစ်ကြောင်းစလုံးမှာ Bagan",
    title: "နာမ်နှစ်ကြိမ်လုံးက ပုဂံကိုပဲ ညွှန်းပါတယ်",
    rule: "ဝါကျနှစ်ကြောင်းမှာ ထပ်နေတဲ့ နာမ်ကို အရင်ရှာပြီး နောက်က ရှင်းလင်းချက်နဲ့ တွဲပါ။",
    sentence: "Bagan is an ancient capital of Myanmar.",
  },
];

export function localGrammarClipNote(sectionId: string, text: string, index: number) {
  if (sectionId !== "1c-apposition-s1" || index === 0) return undefined;
  const matches = appositionNotes
    .map((note) => ({ note, offset: text.indexOf(note.anchor) }))
    .filter(({ offset }) => offset >= 0)
    .sort((a, b) => a.offset - b.offset);
  return matches[0]?.note;
}

export function normaliseGrammarExample(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function grammarSupportExample(section: GrammarSection, candidate?: string) {
  const spokenExample =
    candidate &&
    !section.text.mistakes.some(({ wrongEn }) => normaliseGrammarExample(wrongEn) === normaliseGrammarExample(candidate))
      ? candidate
      : undefined;
  const authored = section.oral.note.examples.find(({ en }) =>
    spokenExample ? normaliseGrammarExample(en) === normaliseGrammarExample(spokenExample) : Boolean(en.trim()),
  );
  const sentence = spokenExample ?? authored?.en ?? section.text.formulas[0]?.exampleEn;
  if (!sentence) return null;
  const formula = section.text.formulas.find(
    ({ exampleEn }) => normaliseGrammarExample(exampleEn) === normaliseGrammarExample(sentence),
  );
  const modal = /^(?:must|should|can)$/i.test(section.titleEn)
    ? section.titleEn.toLowerCase()
    : null;
  const optional =
    modal === "must"
      ? sentence.match(/\b(?:do not|don['’]t|does not|doesn['’]t) have to\b/i)?.[0]
      : undefined;
  const focus = optional
    ? [optional]
    : modal
      ? (sentence.match(new RegExp(`\\b${modal}(?:\\s+not|n['’]t)?(?![\\w'’])`, "gi")) ?? [])
      : (formula?.parts ?? section.text.formulas.flatMap(({ parts }) => parts))
          .filter(
            ({ role, chunk }) =>
              /modal|conjunction|relative|appositive|participle|focus|frame|connector|link/i.test(
                role,
              ) &&
              chunk.trim() &&
              sentence.toLowerCase().includes(chunk.trim().toLowerCase()),
          )
          .map(({ chunk }) => chunk.trim());
  const prohibition = modal === "must" && /\b(?:must not|mustn['’]t)\b/i.test(sentence);
  const deduction = modal === "must" && /\bmust be tired\b/i.test(sentence);
  const rule = optional
    ? "လုပ်ရန် မလိုအပ်ကြောင်း ဖော်ပြသည်။ တားမြစ်ချက် မဟုတ်ပါ။"
    : prohibition
      ? "မလုပ်ရဟု တားမြစ်ထားသည်။ လုပ်ရန် မလိုအပ်ဟု ဆိုလိုခြင်း မဟုတ်ပါ။"
      : deduction
        ? "အထောက်အထားကို အခြေခံပြီး ဖြစ်နိုင်ခြေ အလွန်များကြောင်း ခန့်မှန်းဖော်ပြသည်။"
        : undefined;
  const negativeFormula = optional
    ? "Subject + do / does not have to + base verb"
    : prohibition
      ? section.text.formulas[1]?.formula
      : undefined;
  return {
    sentence,
    translation: authored?.my ?? formula?.exampleMy,
    focus: [...new Set(focus)],
    formula: negativeFormula ?? formula?.formula,
    rule,
    fromScript: Boolean(spokenExample),
  };
}
