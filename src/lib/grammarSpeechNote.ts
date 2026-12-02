import type { GrammarSection } from "@/data/grammar/types";

export type GrammarSupportCue = { sentence: string; start: number };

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
    cues.push({ sentence, start: match.index / script.length });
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
          cue.sentence.length <= 170 &&
          typeof cue.start === "number" &&
          cue.start >= 0 &&
          cue.start < 1,
      )
      .slice(0, 7);
  } catch {
    return [];
  }
}

export function cueAtPlayback(cues: GrammarSupportCue[], currentTime: number, duration: number) {
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  const fraction = currentTime / duration;
  return cues.reduce((current, cue, index) => (cue.start <= fraction ? index : current), 0);
}

function normalise(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function grammarSupportExample(section: GrammarSection, candidate?: string) {
  const spokenExample =
    candidate &&
    !section.text.mistakes.some(({ wrongEn }) => normalise(wrongEn) === normalise(candidate))
      ? candidate
      : undefined;
  const authored = section.oral.note.examples.find(({ en }) =>
    spokenExample ? normalise(en) === normalise(spokenExample) : Boolean(en.trim()),
  );
  const sentence = spokenExample ?? authored?.en ?? section.text.formulas[0]?.exampleEn;
  if (!sentence) return null;
  const formula = section.text.formulas.find(
    ({ exampleEn }) => normalise(exampleEn) === normalise(sentence),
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
