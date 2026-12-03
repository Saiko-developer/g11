import { beforeEach, expect, it, vi } from "vitest";
import { generateTeachingClips } from "./teaching-script-generation.server";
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

it("uses Unit 12 material and preserves the English textbook narration slot", async () => {
  const { getUnitLesson } = await import("./unit-course");
  const { spokenStepAt } = await import("./types");
  m.generate.mockResolvedValue({ output: { clips: [{ index: 0, text: "A paraphrase." }] } });
  const result = await generateTeachingClips("reading", [], [0], new AbortController().signal, 12);
  const lesson = getUnitLesson(12, 12, "reading")!;
  expect(result).toEqual({ clips: [{ index: 0, text: spokenStepAt(lesson, 0).narration }] });
  expect(m.generate.mock.calls[0][0].system).toContain("Intercultural Communication, Unit 12");
  expect(m.generate.mock.calls[0][0].prompt).toContain(spokenStepAt(lesson, 0).segment.english.slice(0, 40));
});
