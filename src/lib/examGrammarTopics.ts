import type { ExamSection, TransformItem } from "./mockExam";

export const EXAM_GRAMMAR_TOPICS = [
  "Modal verbs",
  "Relative clauses",
  "Conditionals",
  "Clauses of reason",
  "Active voice",
  "Passive voice",
  "Reported speech",
  "Direct speech",
  "Apposition",
  "Adjectival phrases",
  "Adjectives with prepositions",
  "Participle phrases",
  "Subject and predicate",
  "Subject–verb agreement",
  "Present simple",
  "Present continuous",
  "Present perfect",
  "Present perfect continuous",
  "Past simple",
  "Past continuous",
  "Past perfect",
  "Future forms",
  "Past habits",
  "Gerunds and infinitives",
  "Gerunds",
  "Infinitives",
  "Correlative conjunctions",
  "Time clauses",
  "Adverbial clauses",
  "Double comparatives",
  "Comparisons",
  "Cleft sentences",
  "Inversion",
  "Introductory phrases",
  "Clauses of concession",
  "Clauses of manner",
  "Clauses of purpose",
  "Clauses of result",
  "Degree and sufficiency",
  "Cause and effect",
  "Agreement responses",
  "Existential sentences",
  "Ellipsis",
  "Negation",
  "Question formation",
  "Sentence coordination",
] as const;

type GrammarTopic = (typeof EXAM_GRAMMAR_TOPICS)[number];
export const UNKNOWN_GRAMMAR_TOPIC = "Sentence transformation";

const canonical = new Map<string, GrammarTopic>(
  EXAM_GRAMMAR_TOPICS.map((topic) => [topic.toLowerCase(), topic]),
);

const legacyTopics: [GrammarTopic, RegExp][] = [
  ["Relative clauses", /\b(?:relative (?:clauses?|pronouns?|adverbs?)|adjective clauses?)\b/],
  [
    "Modal verbs",
    /\bmodal(?: auxiliaries| verbs?)?\b|^(?:can|could|may|might|must|should|shall|would)$/,
  ],
  ["Direct speech", /\bdirect speech\b/],
  ["Reported speech", /\b(?:reported|indirect) speech\b/],
  ["Active voice", /\bactive voice\b/],
  ["Passive voice", /\bpassive\b/],
  ["Conditionals", /\b(?:conditional(?:s| clauses?)?|if clauses?|unless)\b/],
  [
    "Clauses of reason",
    /\b(?:adverbial clauses? of reason|reason clauses?|because(?: of)?|since|as a result of)\b/,
  ],
  ["Clauses of purpose", /\b(?:purpose clauses?|in order (?:to|that)|so as to)\b|^so that$/],
  ["Clauses of result", /\bresult clauses?\b|^so .+ that$|^such .+ that$/],
  ["Clauses of manner", /\b(?:manner clauses?|as if|as though)\b/],
  [
    "Clauses of concession",
    /\b(?:no matter|although|even though|despite|in spite of|concessive clauses?)\b/,
  ],
  ["Correlative conjunctions", /\b(?:either.*or|neither.*nor|both.*and|not only.*but also)\b/],
  ["Agreement responses", /^(?:so|neither)(?: do| does| did| am| is| are| can| will)?$/],
  ["Double comparatives", /\b(?:the more|the less|double comparative)\b/],
  ["Comparisons", /\b(?:comparatives?|superlatives?)\b|^as .+ as$/],
  ["Cleft sentences", /\bcleft\b|^it (?:is|was)\b/],
  [
    "Time clauses",
    /\b(?:time clauses?|adverbial clauses? of time)\b|^(?:before|after|until|when|while)$/,
  ],
  ["Degree and sufficiency", /\b(?:too .+ to|enough to|too to)\b/],
  ["Past habits", /\bused to\b/],
  ["Apposition", /\bapposition\b/],
  ["Participle phrases", /\bparticip(?:le|ial)\b/],
  ["Gerunds and infinitives", /\bgerunds?\b.*\binfinitives?\b/],
  ["Gerunds", /\bgerunds?\b|^(?:without|by) .*(?:ing|v\s*ing)$/],
  ["Infinitives", /\binfinitives?\b/],
  ["Future forms", /\b(?:future|going to)\b/],
  ["Cause and effect", /\b(?:verbs? of cause|linking words? to show cause)\b/],
  ["Ellipsis", /\bomission of verbs\b/],
  ["Existential sentences", /^there (?:is|are|was|were)$/],
];

export function grammarTopic(
  instruction: string,
  sentence = "",
): GrammarTopic | typeof UNKNOWN_GRAMMAR_TOPIC {
  const text = instruction
    .toLowerCase()
    .replace(/[\[\]()'"‘’“”]/g, "")
    .trim();
  const direct = canonical.get(text);
  if (direct) return direct;
  const target = text
    .replace(
      /^(?:(?:rewrite|join|combine|change|transform)(?: the sentences?)?\s+)?(?:using|use)\s+/,
      "",
    )
    .replace(/[.!?]+$/, "")
    .trim();
  if (/^(?:who|whom|whose|which|where|that)$/.test(target)) return "Relative clauses";
  if (target === "if") return "Conditionals";
  // A legacy cue can name a new subject instead of naming the voice change.
  if (
    /^(?:we|they|he|she|people|someone)$/.test(target) &&
    /\b(?:am|is|are|was|were|been|being)\s+(?:\w+ly\s+)?(?:\w+ed|made|built|written|given|taken|known|seen)\b/i.test(
      sentence,
    )
  )
    return "Active voice";
  for (const [topic, pattern] of legacyTopics) {
    if (pattern.test(target)) return topic;
  }
  return UNKNOWN_GRAMMAR_TOPIC;
}

const atEnd =
  /\s*(?:\*\*)?[[(]\s*((?:(?:rewrite|join|combine|change|transform|use|start|begin|omit|replace|put|underline)\b)[^\n\])]+)[\])](?:\*\*)?\.?\s*$/i;

const bareCue =
  /\s*(?:\*\*)?\[\s*(["'‘’“”]?(?:can|could|must|should|who|whom|whose|which|where|if|because)["'‘’“”]?)\s*\](?:\*\*)?\.?\s*$/i;

export function sectionThreeItem(item: TransformItem) {
  const withoutNumber = item.sentence.replace(new RegExp(`^\\s*${item.number}[.)]\\s+`), "");
  const embeddedHint = withoutNumber.match(atEnd) ?? withoutNumber.match(bareCue);
  const sentence = embeddedHint
    ? withoutNumber.slice(0, embeddedHint.index).trimEnd()
    : withoutNumber;
  const topic = grammarTopic(item.instruction ?? "", sentence);
  return {
    ...item,
    sentence,
    instruction:
      topic === UNKNOWN_GRAMMAR_TOPIC && embeddedHint
        ? grammarTopic(embeddedHint[1], sentence)
        : topic,
  };
}

export function examSectionInstructions(section: ExamSection) {
  return section.id === "III" && section.type === "transformation"
    ? "Rewrite each item using the grammar topic shown."
    : section.instructions;
}
