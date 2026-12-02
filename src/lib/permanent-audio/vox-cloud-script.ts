import rules from "./vox-pronunciation-rules.json";

// Reuse the local companion's authored grammar substitutions. Cloud keeps
// sentence punctuation for the model, instead of forcing a render per label.
const form = "V(?:[123]|[-‑–]?[Ii][Nn][Gg])";
const formRun = new RegExp(
  `(?<![A-Za-z0-9_./+-])(?:V1[-–]V2[-–]V3|${form}(?:[ \\t]*(?:/|→|->)[ \\t]*${form})*)(?![A-Za-z0-9_/+-]|\\.[A-Za-z0-9_])`,
  "g",
);
const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const choices = new RegExp(
  `(?<![A-Za-z0-9_/.+-])(?:${rules.GRAMMAR_CHOICES.map((group) =>
    group.map(escape).join("[ \\t]*/[ \\t]*"),
  ).join("|")})(?![A-Za-z0-9_/]|\\.[A-Za-z0-9_])`,
  "giu",
);
const suffix =
  /(?<![A-Za-z0-9_/])(?:\+s\/es|(?:Verb)?-ed[ \t]*\/[ \t]*irregular|-ing\/-ed)(?![A-Za-z0-9_/])/gi;
const verbForms: Record<string, string> = rules.VERB_FORMS;
const suffixSpeech: Record<string, string> = rules.SUFFIX_SPEECH;
const sentence = /[။!?]+|\.(?=\s|[\u1000-\u109f]|$)/gu;

export function prepareVoxCloudScript(script: string) {
  return script
    .replace(/\b(Either)\.{3}(or)\s*\/\s*(Neither)\.{3}(nor)\b/gi, "$1 $2, and $3 $4")
    .replace(formRun, (notation) =>
      notation
        .split(/\s*(?:→|->)\s*/)
        .map((group) => {
          const forms = group.split(/\s*(?:\/|(?<=V[123])[-–](?=V[123]))\s*/);
          const spoken = forms.map((value) => verbForms[value] ?? "Verb plus I N G");
          return forms.join("/") === "V1/V2/V3"
            ? "Verb Form One, Verb Form Two, and Verb Form Three"
            : spoken.join(" or ");
        })
        .join(" changes to "),
    )
    .replace(suffix, (notation) => suffixSpeech[notation.toLowerCase().replace(/\s/g, "")])
    .replace(/ကြိယာ\s*\/\s*ကံ\s*\/\s*ဝိသေသန/g, "ကြိယာ၊ ကံ၊ ဝိသေသန")
    .replace(choices, (match) =>
      match.replace(/\s*\/\s*/g, /[\u1000-\u109f]/.test(match) ? " သို့မဟုတ် " : " or "),
    )
    .replace(
      /(grammar (?:formula|pattern)|sentence (?:structure|pattern)|word order|ဝါကျ(?:ဖွဲ့စည်း|တည်ဆောက်)ပုံ|ပုံစံကို ဘုတ်မှာ ဒီလို မှတ်ထားမယ်)\s*[:：—–]\s*S\s*\+\s*V\s*\+\s*O\b/gi,
      "$1၊ Subject plus Verb plus Object",
    )
    .replace(
      /^(\s*[•●▪]?\s*ပုံစံ\s*\([1-9၁-၉]\)\s*[:：])([^\n]+)/gm,
      (_, heading, formula: string) =>
        heading + formula.replace(/\+\s*is\s+are\s*\+/gi, "+ is or are +"),
    )
    .replace(/(?:->|→)/gu, " changes to ")
    .replace(/\+/gu, " plus ")
    .replace(/[()[\]{}"“”‘’`|<>•●▪—/:：]/gu, (symbol, offset: number, text: string) =>
      symbol === "’" &&
      /[A-Za-z]/.test(text[offset - 1] ?? "") &&
      /[A-Za-z]/.test(text[offset + 1] ?? "")
        ? "'"
        : " ",
    )
    .replace(/[\t ]+/gu, " ")
    .trim();
}

export type VoxCloudPart = { text: string; sentenceEnd: boolean };

export function voxCloudScriptParts(script: string) {
  return splitPreparedVoxCloudScript(prepareVoxCloudScript(script));
}

export function splitPreparedVoxCloudScript(text: string) {
  const limit = 680; // Leaves room under the Space's source-documented 1,200-character limit.
  const parts: VoxCloudPart[] = [];
  let remaining = text;
  while (remaining.length > limit) {
    const window = remaining.slice(0, limit);
    const endings = [...window.matchAll(sentence)]
      .map((match) => match.index + match[0].length)
      .filter((index) => index < limit || /\s/.test(remaining[index] ?? ""));
    let cut = endings.at(-1) ?? 0;
    if (!cut) cut = Math.max(window.lastIndexOf(" "), window.lastIndexOf("\n"));
    if (!cut || cut < 0) {
      const graphemes = new Intl.Segmenter("my", { granularity: "grapheme" }).segment(remaining);
      cut = graphemes.containing(limit)?.index ?? 0;
    }
    if (!cut) throw Error("An audio script segment exceeds the provider limit.");
    parts.push({ text: remaining.slice(0, cut).trim(), sentenceEnd: endings.includes(cut) });
    remaining = remaining.slice(cut).trim();
  }
  if (remaining) parts.push({ text: remaining, sentenceEnd: true });
  if (!parts.length) throw Error("The teaching script has no text to synthesize.");
  return parts;
}

// The public Space also enforces a token budget. Myanmar characters are
// heavier than Latin text and a reference clip uses up to 315 audio tokens.
export function voxCloudNeedsShorterPart(part: VoxCloudPart) {
  let estimate = 0;
  for (const character of part.text) {
    const code = character.codePointAt(0)!;
    estimate +=
      code < 128
        ? 0.35
        : (code >= 0x1000 && code <= 0x109f) ||
            (code >= 0xa9e0 && code <= 0xa9ff) ||
            (code >= 0xaa60 && code <= 0xaa7f)
          ? 3.25
          : 1.4;
  }
  return estimate > 1200;
}

export function splitVoxCloudPart(part: VoxCloudPart): [VoxCloudPart, VoxCloudPart] | null {
  const { text } = part;
  const middle = Math.floor(text.length / 2);
  const low = Math.max(1, Math.floor(text.length * 0.3));
  const high = Math.ceil(text.length * 0.7);
  const closest = (boundaries: number[]) =>
    boundaries
      .filter((index) => index >= low && index <= high && index < text.length)
      .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0];
  const atSentence = closest(
    [...text.matchAll(sentence)].map((match) => match.index + match[0].length),
  );
  const words = new Intl.Segmenter("my", { granularity: "word" }).segment(text);
  const graphemes = new Intl.Segmenter("my", { granularity: "grapheme" }).segment(text);
  const at =
    atSentence ??
    closest([...words].map((word) => word.index)) ??
    graphemes.containing(middle)?.index;
  if (!at || !text.slice(0, at).trim() || !text.slice(at).trim()) return null;
  return [
    { text: text.slice(0, at).trim(), sentenceEnd: at === atSentence },
    { text: text.slice(at).trim(), sentenceEnd: part.sentenceEnd },
  ];
}
