import { planPastedTeachingText } from "./teaching-script";
import { generatePastedTeachingClips } from "./teaching-script-generation.server";
import { beforeEach, expect, it, vi } from "vitest";
import {
  generateGrade12BoardSupport,
  generateGrade12BoardBatch,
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

it("uses sentence-dependent explanations and the Blues example only for Reading", async () => {
  m.generate.mockResolvedValue({ output: { clips: ["အလွယ်ပြောရရင် ဒီလိုပါ။"] } });
  const examples = [{ unit: 3, clips: ["အရင်ဆရာပြောစာသား။"] }];
  const signal = new AbortController().signal;
  await generateSupplementalTeachingClips(4, "reading", "Paragraph one", examples, signal);
  await generateSupplementalTeachingClips(4, "writing", "Exercise B", examples, signal);

  const [[reading], [writing]] = m.generate.mock.calls;
  expect(reading.system).toContain("Read a short, clear sentence as a whole");
  expect(reading.system).toContain("only as many meaningful phrases or clauses as learners need");
  expect(reading.system).toContain("briefly restate the whole idea in simple Burmese");
  expect(reading.system).toContain("Skip recaps when the meaning is already clear");
  expect(reading.system).toContain(
    "And the slow sad soulful music of the African Americans ပြီးတော့",
  );
  expect(reading.system).toContain(
    "Keep the actual lesson grounded in the selected textbook passage",
  );
  expect(reading.system).toContain("Privately identify the main clause");
  expect(reading.system).toContain("give only the English group and its Burmese meaning");
  expect(reading.system).toContain("Do not insert grammar labels, idiom definitions");
  expect(reading.system).toContain("exactly two consecutive separate clips per complete textbook sentence");
  expect(reading.system).toContain("WHY the writer uses it in THIS particular sentence");
  expect(reading.system).toContain("After translating the whole sentence, give a brief grammar usage explanation");
  expect(reading.system).toContain(
    [
      "he or she အဲဒီလူမှာ",
      "has ရှိတယ်",
      "the natural skill of growing plants successfully အပင်တွေကို ကောင်းကောင်း စိုက်ပျိုးနိုင်တဲ့ မွေးရာပါ ကျွမ်းကျင်မှု။",
      "ဒီဝါကျမှာ if နဲ့ စတဲ့အပိုင်းက",
    ].join("\n"),
  );
  expect(reading.prompt).toContain("Emotion means a strong human feeling");
  expect(writing.system).not.toContain("is called blues");
});

it("grounds the Unit 1 Reading whiteboard in the current spoken textbook lines", async () => {
  const first = "Manner refers to the way of doing something.";
  const second = "Manners refers to the way a person behaves in society.";
  m.generate.mockResolvedValue({
    output: {
      title: "Manner and manners",
      notes: ["Manner က လုပ်ပုံလုပ်နည်းပါ။", "Manners က လူမှုအမူအကျင့်ပါ။"],
      focus: ["Manner", "Manners", "the way", "etiquette"],
      example: first,
    },
  });
  const support = await generateGrade12BoardSupport(
    `ဒီနေ့ သင်ခန်းစာ စပါမယ်။ ${first} ${second}`, "reading", new AbortController().signal, 1,
  );
  expect(support?.example).toBe("‘Manner’ refers to the way of doing something.");
  expect(support?.focus).toEqual(["Manner", "Manners", "the way"]);
  const [{ prompt, system }] = m.generate.mock.calls[0];
  expect(prompt).toContain('label="textbook_lines_already_spoken_in_this_clip"');
  expect(prompt).toContain(support?.example);
  expect(prompt).not.toContain("at mealtimes");
  expect(system).toContain("Never merge two sentences");
  expect(system).toContain("in the order the teacher explains them");
});

it("keeps one spoken sentence and drops invented examples only in the Unit 1 Reading draft", async () => {
  for (const [example, expected] of [
    ["Manner refers to a way. Manners describe behaviour.", "Manner refers to a way."],
    ["This line was invented.", undefined],
  ] as const) {
    m.generate.mockResolvedValue({
      output: {
        title: "Manner and manners", notes: ["မှတ်စု တစ်"], focus: ["invented"],
        example, incorrect: "This is also invented.",
      },
    });
    const signal = new AbortController().signal;
    const narration = "Manner refers to a way. Manners describe behaviour.";
    await expect(generateGrade12BoardSupport(narration, "reading", signal, 1))
      .resolves.toMatchObject({ example: expected, incorrect: undefined, focus: [] });
    await expect(generateGrade12BoardSupport(narration, "reading", signal, 2))
      .resolves.toMatchObject({ example, focus: ["invented"] });
  }
});

it("generates multiple independently identified whiteboards in one request", async () => {
  const support = { title: "Point", notes: ["Note"], focus: [], formulas: [] };
  m.generate.mockResolvedValue({ output: { boards: [{ id: "b", support }, { id: "a", support }] } });
  const entries = [{ id: "a", text: "First narration" }, { id: "b", text: "Second narration" }];
  expect(await generateGrade12BoardBatch(entries, "writing", new AbortController().signal, 3))
    .toEqual([{ id: "a", support }, { id: "b", support }]);
  expect(m.generate).toHaveBeenCalledTimes(1);
  expect(m.generate.mock.calls[0][0].maxRetries).toBe(0);
  expect(m.generate.mock.calls[0][0].prompt).toContain("Second narration");
  m.generate.mockResolvedValue({ output: { boards: [{ id: "a", support }, { id: "a", support }] } });
  await expect(generateGrade12BoardBatch(entries, "writing", new AbortController().signal, 3)).rejects.toThrow("duplicate");
  m.generate.mockResolvedValue({ output: { boards: [{ id: "a", support }] } });
  await expect(generateGrade12BoardBatch(entries, "writing", new AbortController().signal, 3)).rejects.toThrow("Incomplete");
});

it("allows a benchmark above the regular batch limit with one generation call", async () => {
  const entries = Array.from({ length: 40 }, (_, i) => ({ id: String(i), text: "Saved narration" }));
  const support = { title: "Point", notes: ["Note"], focus: [], formulas: [] };
  m.generate.mockResolvedValue({ output: { boards: entries.map(({ id }) => ({ id, support })) },
    usage: { inputTokens: 2000, outputTokens: 4000 }, finishReason: "stop" });
  const onMetrics = vi.fn();
  await expect(generateGrade12BoardBatch(entries, "writing", new AbortController().signal, 3)).rejects.toThrow("Invalid whiteboard batch");
  expect(m.generate).not.toHaveBeenCalled();
  const result = await generateGrade12BoardBatch(entries, "writing", new AbortController().signal, 3, { maxOutputTokens: 32000, onMetrics });
  expect(result).toHaveLength(40);
  expect(m.generate).toHaveBeenCalledTimes(1);
  expect(m.generate.mock.calls[0][0].maxOutputTokens).toBe(32000);
  expect(onMetrics).toHaveBeenCalledWith(expect.objectContaining({ inputTokens: 2000, outputTokens: 4000, finishReason: "stop" }));
});


it("uses Hydrogen only for teaching narration, not whiteboards", async () => {
  m.generate.mockResolvedValue({ output: { clips: ["စိတ်ခံစားချက်ကို လေ့လာပါ။"] } });
  await generateSupplementalTeachingClips(4, "reading", "Paragraph one", [{ unit: 3, clips: ["စာသား။"] }], new AbortController().signal);
  expect(m.model).toHaveBeenLastCalledWith(process.env.GEMINI_TEACHING_SCRIPT_MODEL?.trim() || "gemini-4-hydrogen");
  m.generate.mockResolvedValue({ output: { title: "Point", notes: ["Note"], focus: [], formulas: [] } });
  await generateGrade12BoardSupport("Saved narration", "writing", new AbortController().signal, 4);
  expect(m.model).toHaveBeenLastCalledWith();
});

it("rejects invented or incomplete Unit 4 Exercise B questions", async () => {
  m.generate.mockResolvedValue({ output: { clips: ["Having good judgment. ရှာကြည့်ပါ။"] } });
  await expect(generateSupplementalTeachingClips(4, "reading", "Exercise B", [{ unit: 3, clips: ["စာသား။"] }], new AbortController().signal)).resolves.toEqual({ reason: "invalid_output" });
  expect(m.generate.mock.calls[0][0].prompt).toContain('label="exact_selected_exercise"');
});

it("rejects an exercise letter absent from the selected section", async () => {
  await expect(generateSupplementalTeachingClips(4, "reading", "Exercise Z", [{ unit: 3, clips: ["စာသား။"] }], new AbortController().signal)).resolves.toEqual({ reason: "invalid_focus" });
  expect(m.generate).not.toHaveBeenCalled();
});


it("accepts ExerciseA without whitespace and sends only the selected exercise", async () => {
  m.generate.mockResolvedValue({ output: { clips: ["Paragraph 1 မြန်မာလို။ Paragraph 2 မြန်မာလို။ Paragraph 3 မြန်မာလို။ Paragraph 4 မြန်မာလို။ Paragraph 5 မြန်မာလို။"] } });
  const result = await generateSupplementalTeachingClips(4, "reading", "ExerciseA", [{ unit: 3, clips: ["စာသား။"] }], new AbortController().signal);
  expect(result.clips).toHaveLength(1);
  const [{ prompt, maxOutputTokens }] = m.generate.mock.calls[0];
  expect(prompt).toContain('label="exact_selected_exercise"');
  expect(prompt).not.toContain("Complete the sentences with the appropriate answers");
  expect(maxOutputTokens).toBeLessThan(12000);
});


it("returns two-question batches with original numbering and next offset", async () => {
  m.generate.mockResolvedValue({ output: { clips: ["Paragraph 1 မြန်မာလို။", "Paragraph 2 မြန်မာလို။"] } });
  const result = await generateSupplementalTeachingClips(4, "reading", "Exercise A", [{ unit: 3, clips: ["စာသား။"] }], new AbortController().signal, undefined, 0);
  expect(result).toMatchObject({ nextOffset: 2, totalQuestions: 5, completedQuestions: 2 });
  m.generate.mockResolvedValue({ output: { clips: ["Paragraph 5 မြန်မာလို။"] } });
  await expect(generateSupplementalTeachingClips(4, "reading", "Exercise A", [{ unit: 3, clips: ["စာသား။"] }], new AbortController().signal, undefined, 4, true)).resolves.toMatchObject({ nextOffset: null, completedQuestions: 5 });
  expect(m.model).toHaveBeenLastCalledWith("gemini-3.8-flash");
});


it("allows the configured Flash model without changing the global default", async () => {
  m.generate.mockResolvedValue({ output: { clips: ["စာသား။"] } });
  await generateSupplementalTeachingClips(4, "reading", "Paragraph one", [{ unit: 3, clips: ["စာသား။"] }], new AbortController().signal, undefined, undefined, false, "flash35");
  expect(m.model).toHaveBeenLastCalledWith();
});


it("plans pasted exercise instruction and numbered questions while removing copied UI controls", () => {
  const items = planPastedTeachingText("### E. Complete the sentences.\n1. His skill is the main \\_\\_ in solving problems.\n**Check AnswerReveal answer**\n2. He hates injustice.", "exercise");
  expect(items).toHaveLength(3);
  expect(items[0]).toMatchObject({ intro: true, clips: 1 });
  expect(items[1].text).not.toContain("Check Answer");
  expect(items[1].text).toContain("__");
  expect(planPastedTeachingText("He is tired. She is happy.", "passage")).toHaveLength(2);
});

it("uses full-sentence translation and one clip for a pasted exercise question", async () => {
  m.generate.mockResolvedValue({ output: { clips: ["He hates injustice. သူ မတရားမှုကို မုန်းပါတယ်။ စဉ်းစားပါ။"] } });
  await expect(generatePastedTeachingClips("1. He hates injustice.", "exercise", 0, "", new AbortController().signal)).resolves.toMatchObject({ completedQuestions: 1, nextOffset: null });
  expect(m.generate.mock.calls[0][0].system).toContain("NEVER translate phrase by phrase");
});


it("falls back to direct Flash Lite on a whiteboard rate limit", async () => {
  m.model.mockImplementation((id?: string) => ({ modelId: id ?? "gemini-3.5-flash" }));
  const support = { title: "Point", notes: ["Note"], focus: [], formulas: [] };
  m.generate.mockRejectedValueOnce(Object.assign(new Error("quota"), { statusCode: 429 }))
    .mockResolvedValueOnce({ output: support });
  await expect(generateGrade12BoardSupport("Saved narration", "writing", new AbortController().signal, 4)).resolves.toEqual(support);
  expect(m.generate.mock.calls.map(call => call[0].model.modelId)).toEqual(["gemini-3.5-flash", "gemini-3.5-flash-lite"]);
});
it("tries both direct fallback models for a rate-limited batch", async () => {
  m.model.mockImplementation((id?: string) => ({ modelId: id ?? "gemini-3.5-flash" }));
  const entries = [{ id: "a", text: "First" }, { id: "b", text: "Second" }];
  const support = { title: "Point", notes: ["Note"], focus: [], formulas: [] };
  m.generate.mockRejectedValueOnce(Object.assign(new Error("quota"), { statusCode: 429 }))
    .mockRejectedValueOnce(Object.assign(new Error("busy"), { statusCode: 503 }))
    .mockResolvedValueOnce({ output: { boards: entries.map(({id}) => ({id,support})) } });
  await expect(generateGrade12BoardBatch(entries, "writing", new AbortController().signal, 3)).resolves.toHaveLength(2);
  expect(m.generate.mock.calls.map(call => call[0].model.modelId)).toEqual(["gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3.8-flash"]);
});
it("does not switch models on invalid requests", async () => {
  m.generate.mockRejectedValueOnce(Object.assign(new Error("invalid"), { statusCode: 400 }));
  await expect(generateGrade12BoardSupport("Saved narration", "writing", new AbortController().signal, 4)).rejects.toThrow("invalid");
  expect(m.generate).toHaveBeenCalledTimes(1);
});
