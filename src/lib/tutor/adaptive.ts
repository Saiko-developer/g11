import {
  prepareVoxCloudScript,
  splitPreparedVoxCloudScript,
  splitVoxCloudPart,
  voxCloudNeedsShorterPart,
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

const PLAIN_SPEECH_FORMAT = `
Inside voice blocks, write plain speech. Avoid parentheses, square brackets, curly braces,
slashes and dashes. Say the words inside brackets naturally, use words such as "or" for
alternatives, and speak grammar notation in full, such as "Verb Form Three" or "Verb plus I N G".
Use ordinary sentence punctuation for pauses, including Burmese commas and sentence endings.
Keep exact written notation and punctuation in board blocks when useful.
`;

export const ADAPTIVE_VOICE_FORMAT = `
The student requested an oral explanation. Begin immediately with <voice_only> and put the
complete natural spoken answer inside one or more <voice_only>...</voice_only> blocks.
A written-only answer cannot satisfy a voice request. Do not output <ui_display> or one combined short note.
Follow each teaching block with <board>supporting Markdown</board> for that block only.
For grammar or sentence teaching, write the exact full English example sentence(s) discussed in
that block, paired with the relevant formula or correction where useful. Quote complete examples
in the spoken explanation too. A greeting or casual reply needs no board.
Use a single voice block for short replies. Divide detailed explanations at changes in concept.
Use boards only when helpful: examples, rules, formulas, corrections, translations, or writing.
Never use the board as a transcript or a separate summary. Put all student-requested material
that is best read on screen in the relevant board. Give the full explanation in the voice blocks.
Explain why each point matters and how to apply it in natural spoken Burmese. Walk through the
examples as a teacher. Never recite the board's headings, bullet points or example sentences
without teaching around them. For an essay, explain how to develop each paragraph and connect ideas.
For this voice reply, use generic examples and exclude personal names, contacts, identifiers,
addresses and private student details throughout the response, including outside any tags.
The spoken answer is sent to a third-party voice provider.
${PLAIN_SPEECH_FORMAT}`;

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
  teacherNarration?: true;
  /** Client-only state: more signed chunks may follow. */
  incremental?: boolean;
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
  "tutor-voice-prefix": TutorVoiceTicket;
  "popup-voice-prefix": TutorVoiceTicket;
  "popup-voice": TutorVoiceTicket;
  "popup-voice-provider": { provider: "vox" | "gemini" };
  "tutor-voice-status": { state: "unavailable"; reason?: TutorVoiceUnavailableReason };
};

/** Only for spoken Popup text, after grammar notation expansion and privacy redaction.
 * Preserve the words inside delimiters. Replace separators with spaces, not joins.
 */
export function plainPopupSpeech(text: string) {
  return text
    .replace(/\+/gu, " plus ")
    .replace(/&/gu, " and ")
    .replace(/([\p{Nd}])\s*%/gu, "$1 percent")
    .replace(/[()[\]{}/*_#@%\p{Pd}−]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

export function tutorSpeechChunks(scenes: TeachingScene[], popup = false): TutorSpeechChunk[] {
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
      const speech = prepareVoxCloudScript(safe)
        .replace(/(?<![\p{L}\p{N}])\p{Pd}(ing|ed)\b/giu, (_, suffix: string) =>
          suffix.toUpperCase().split("").join(" "),
        )
        .replace(/[\p{Pd}−]/gu, " ")
        .replace(/[\t ]+/gu, " ")
        .trim();
      const spoken = popup ? plainPopupSpeech(speech) : speech;
      if (!/[\p{L}\p{N}]/u.test(spoken)) continue;
      for (const part of splitPreparedVoxCloudScript(spoken)) add(part, index);
    }
  }
  return chunks;
}

export const TUTOR_ORAL_RECOVERY_FORMAT = `
The earlier Tutor answer has screen material but lacks a usable spoken explanation.
Keep the screen material as reference and produce distinct teacher narration in natural spoken Burmese.
Teach how and why, walking the student through the rule, example, or writing choices.
English example sentences are welcome inside a Burmese explanation. For writing, show how to
develop the main idea into sentences and connect paragraphs. Never read the outline or notes verbatim.
Return only the requested number of blocks, each exactly <voice_only>spoken explanation</voice_only>.
Do not return board tags, Markdown, lists, headings or a transcript of the support material.
Use generic examples and omit names, contacts, addresses, identifiers and private details.
The narration is for a third-party voice service.
${PLAIN_SPEECH_FORMAT}`;

function speechIdentity(text: string) {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, "");
}

/** Spoken blocks must be separate from the screen material, including after recovery. */
export function tutorSpokenScenes(
  reply: ReturnType<typeof parseTutorReply>,
  recovered?: string,
): TeachingScene[] {
  const screen = reply.scenes.length ? reply.scenes : [{ oral: "", board: reply.text }];
  const supplied = recovered === undefined ? screen : parseTutorReply(recovered).scenes;
  if (supplied.length !== screen.length) return [];
  const screenText = screen.map(({ board }) => speechIdentity(board)).filter(Boolean);
  const spoken = screen.map(({ board }, index) => {
    const oral = supplied[index].oral;
    const identity = speechIdentity(oral);
    const tooClose = screenText.some(
      (card) => card === identity || (identity.length >= 10 && card.includes(identity)),
    );
    const listLines = oral.match(/^\s*(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+)/gm) ?? [];
    return { board, oral: tooClose || listLines.length >= 2 ? "" : oral };
  });
  return spoken;
}
