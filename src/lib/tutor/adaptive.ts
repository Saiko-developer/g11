import {
  splitVoxCloudPart,
  voxCloudNeedsShorterPart,
  voxCloudScriptParts,
} from "@/lib/permanent-audio/vox-cloud-script";

export const ADAPTIVE_FORMAT = `
Answer in the style and length the student needs. Greeting or casual conversation: friendly and brief.
Simple question: answer directly. Grammar: explain the reasoning in natural spoken Burmese with relevant
examples. Vocabulary: meaning, usage, pronunciation and examples as relevant. Corrections: show the
original and corrected sentences, then explain the change. Translation: give the translation, with
explanation only where helpful. Writing: show the requested structure, sentences or paragraphs.
Exercises: give questions, hints and feedback as appropriate. Follow-up: use prior turns and focus on
what still needs explaining. Do not force a summary or the same structure on every answer.
`;

export const ADAPTIVE_VOICE_FORMAT = `
For Tutor voice replies, use this exact format. Do not output <ui_display> or one combined short note.
Output one or more <voice_only>natural spoken explanation</voice_only> blocks.
Follow each teaching block with <board>supporting Markdown</board> for that block only.
For grammar or sentence teaching, write the exact full English example sentence(s) discussed in
that block, paired with the relevant formula or correction where useful. Quote complete examples
in the spoken explanation too. A greeting or casual reply needs no board.
Use a single voice block for short replies. Divide detailed explanations at changes in concept.
Use boards only when helpful: examples, rules, formulas, corrections, translations, or writing.
Never use the board as a transcript or a separate summary. Put all student-requested material
that is best read on screen in the relevant board. Give the full explanation in the voice blocks.
The voice blocks are sent to a third-party voice provider; omit personal names, contacts, identifiers
and private student details. Use generic examples when necessary. Copy no private identifiers to voice.
`;

export type TeachingScene = { oral: string; board: string };
const marker = /<(\/)?(voice_only|voice|board|ui_display)\s*>/gi;

export function parseTutorReply(raw: string) {
  const scenes: TeachingScene[] = [];
  const matches = [...raw.matchAll(marker)];
  const tagged = matches.length > 0 || /^\s*<(?:voice|board|ui_)/i.test(raw);
  if (!tagged) return { scenes, text: raw.trim(), tagged };
  for (const [index, match] of matches.entries()) {
    if (match[1]) continue;
    const next = matches[index + 1];
    const body = raw
      .slice(match.index + match[0].length, next?.index)
      .replace(/<\/?[a-z_]*$/i, "")
      .trim();
    if (/^voice(?:_only)?$/i.test(match[2])) {
      if (body) scenes.push({ oral: body, board: "" });
    } else if (scenes.length && body) {
      const scene = scenes[scenes.length - 1];
      scene.board = scene.board ? scene.board + "\n\n" + body : body;
    } else if (body) scenes.push({ oral: "", board: body });
  }
  return {
    scenes,
    text: scenes
      .map((scene) => [scene.oral, scene.board].filter(Boolean).join("\n\n"))
      .join("\n\n"),
    tagged,
  };
}

export type TutorSpeechChunk = { text: string; scene: number; sentenceEnd: boolean };
export type TutorVoiceTicket = {
  id: string;
  chunks: { token: string; scene: number; examples?: string[] }[];
};

export function tutorChunkExamples(text: string) {
  const sentences = text.matchAll(
    /\b(?:I|You|He|She|It|We|They|There|This|That|The)(?: [a-zA-Z][a-zA-Z'-]*){1,16}(?=[.!?]|\s*[\u1000-\u109f]|$)[.!?]?/g,
  );
  return [...new Set(Array.from(sentences, ([sentence]) => sentence.trim()))].slice(0, 3);
}
export type TutorVoiceUnavailableReason =
  "signIn" | "unconfigured" | "restricted" | "textOnly" | "temporary";

export type TutorVoiceData = {
  "tutor-voice": TutorVoiceTicket;
  "tutor-voice-status": { state: "unavailable"; reason?: TutorVoiceUnavailableReason };
};

export function tutorSpeechChunks(scenes: TeachingScene[]): TutorSpeechChunk[] {
  const chunks: TutorSpeechChunk[] = [];
  const add = (part: { text: string; sentenceEnd: boolean }, scene: number) => {
    const halves = voxCloudNeedsShorterPart(part) && splitVoxCloudPart(part);
    if (halves) {
      for (const piece of halves) add(piece, scene);
    } else chunks.push({ ...part, scene });
  };
  for (const [index, { oral }] of scenes.entries()) {
    if (oral.trim()) {
      const safe = oral
        .replace(/https?:\/\/\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,}/giu, "ကိုယ်ရေးအချက်အလက်")
        .replace(
          /(?<![\p{L}\p{N}])(?:\+95[ -]?9|09|\+၉၅[ -]?၉|၀၉)(?:[ -]?\p{Nd}){7,10}(?!\p{Nd})/gu,
          "ကိုယ်ရေးအချက်အလက်",
        );
      if (!/[\p{L}\p{N}]/u.test(safe)) continue;
      for (const part of voxCloudScriptParts(safe)) add(part, index);
    }
  }
  return chunks;
}
