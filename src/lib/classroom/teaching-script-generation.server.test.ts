import { beforeEach, expect, it, vi } from "vitest";
import {
  generateSupplementalTeachingClips,
  generateTeachingClips,
} from "./teaching-script-generation.server";
import { GENERATED_TEACHING_SKILLS } from "./teaching-script";

const m = vi.hoisted(() => ({ generate: vi.fn(), model: vi.fn() }));
vi.mock("ai", () => ({ generateText: m.generate, Output: { object: vi.fn() } }));
vi.mock("@/lib/ai-gateway.server", () => ({ getDirectGeminiChatModel: m.model }));

beforeEach(() => {
  vi.resetAllMocks();
  m.model.mockReturnValue({ modelId: "configured-gemini" });
});
it.each(GENERATED_TEACHING_SKILLS)(
  "sends real %s sources and same-skill Grade 10 teaching references",
  async (skill) => {
    const text = "ဒီအပိုင်းမှာ စာကြောင်းကို လေ့လာကြမယ်။";
    m.generate.mockResolvedValue({ output: { clips: [{ index: 2, text }] } });
    expect(await generateTeachingClips(skill, [], [2], new AbortController().signal)).toEqual({
      clips: [{ index: 2, text }],
    });
    const [{ prompt, maxRetries }] = m.generate.mock.calls[0];
    expect(prompt).toContain('label="grade12_textbook_and_translations"');
    expect(prompt).toContain('label="grade10_same_skill_teaching_style"');
    expect(prompt).toContain('label="grade12_practice_and_available_answers"');
    expect(prompt).toContain(
      {
        reading: "manners",
        vocabulary: "compound",
        listening: "radio programme",
        speaking: "foreigners",
        writing: "Dear Ma Ma Gyi",
      }[skill],
    );
    expect(maxRetries).toBe(0);
  },
);
it.each([
  [
    { index: 0, text: "စာသား (noun)" },
    { index: 1, text: "Valid." },
  ],
  [
    { index: 0, text: "Valid." },
    { index: 0, text: "Duplicate." },
  ],
  [{ index: 0, text: "Missing a clip." }],
])(
  "rejects the full batch when the output is incomplete, duplicate or unsafe",
  async (...clips) => {
    m.generate.mockResolvedValue({ output: { clips } });
    expect(
      await generateTeachingClips("writing", [], [0, 1], new AbortController().signal),
    ).toEqual({ reason: "invalid_output" });
  },
);
it("returns a clear missing-key result without calling another provider", async () => {
  m.model.mockReturnValue(null);
  expect(await generateTeachingClips("writing", [], [0], new AbortController().signal)).toEqual({
    reason: "missing_gemini",
  });
  expect(m.generate).not.toHaveBeenCalled();
});

it("preserves the textbook's exact Reading line in an English narration slot", async () => {
  m.generate.mockResolvedValue({
    output: { clips: [{ index: 0, text: "The prompt was paraphrased." }] },
  });
  const result = await generateTeachingClips("reading", [], [0], new AbortController().signal);
  expect(result).toEqual({
    clips: [{ index: 0, text: "‘Manner’ refers to the way of doing something." }],
  });
});

it("grounds a later unit in its own textbook and uses the saved Grade 12 format", async () => {
  const examples = [{ unit: 3, clips: ["အရင်ဆရာပြောစာသား။"] }];
  const sentence = "ဒီစာကြောင်းကို အတူတူ လေ့လာကြမယ်။ ";
  const longClip = sentence.repeat(84).trim();
  m.generate.mockResolvedValue({ output: { clips: [longClip, "ဒီဥပမာကို မှတ်ထားပါ။"] } });
  const result = await generateSupplementalTeachingClips(
    4,
    "reading",
    "Paragraph one",
    examples,
    new AbortController().signal,
  );
  if (!result.clips) throw Error("Draft was rejected");
  expect(result.clips.length).toBeGreaterThan(2);
  expect(result.clips.every((clip) => clip.length <= 2000)).toBe(true);
  expect(result.clips.slice(0, -1).join(" ")).toBe(longClip);
  expect(result.clips.at(-1)).toBe("ဒီဥပမာကို မှတ်ထားပါ။");
  const [{ prompt }] = m.generate.mock.calls[0];
  expect(prompt).toContain("Emotion means a strong human feeling");
  expect(prompt).toContain("Try to be a peacemaker");
  expect(prompt).toContain("အရင်ဆရာပြောစာသား။");
  expect(prompt).toContain("Paragraph one");
});

it.each([...':"(){}[]-/'])("rejects forbidden character %s in the batch", async (character) => {
  m.generate.mockResolvedValue({
    output: { clips: ["ဆရာနဲ့အတူ ကြည့်ပါ။", `English${character}word`] },
  });
  expect(
    await generateSupplementalTeachingClips(
      12,
      "writing",
      "",
      [{ unit: 3, clips: ["အရင်စာသား။"] }],
      new AbortController().signal,
    ),
  ).toEqual({ reason: "invalid_output" });
});

it("requires an earlier saved same-section example before calling Gemini", async () => {
  expect(
    await generateSupplementalTeachingClips(12, "vocabulary", "", [], new AbortController().signal),
  ).toEqual({ reason: "missing_reference" });
  expect(m.generate).not.toHaveBeenCalled();
});

it.each([
  [
    "reading",
    "read the original English words and immediately follow with its natural Burmese meaning",
  ],
  ["vocabulary", "identify the required part of speech"],
  ["listening", "a first listen for the main idea"],
  ["speaking", "practise it aloud"],
  ["writing", "brainstorm original ideas"],
] as const)(
  "teaches the %s method without revealing assigned answers, including on regeneration",
  async (skill, method) => {
    m.generate.mockResolvedValue({ output: { clips: ["ဒီနည်းလမ်းကို ကိုယ်တိုင် စမ်းကြည့်ပါ။"] } });
    const previousClip = "The answer is in the second paragraph.";
    await generateSupplementalTeachingClips(
      4,
      skill,
      "Exercise B",
      [{ unit: 3, clips: ["အရင်ဆရာပြောစာသား။"] }],
      new AbortController().signal,
      previousClip,
    );
    const [{ system, prompt }] = m.generate.mock.calls[0];
    expect(system).toContain(method);
    expect(system).toContain("never give the answer");
    expect(system).toContain("tell the student where to find the answer");
    expect(system).toContain(
      "takes priority over examples, the selected focus and a draft being regenerated",
    );
    expect(prompt).toContain(previousClip);
  },
);
