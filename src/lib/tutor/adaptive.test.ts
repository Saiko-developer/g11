import { describe, expect, it } from "vitest";
import {
  parseTutorReply,
  tutorChunkExamples,
  tutorSpokenScenes,
  tutorSpeechChunks,
} from "./adaptive";
import { prepareVoxCloudScript } from "@/lib/permanent-audio/vox-cloud-script";

describe("adaptive Tutor response format", () => {
  it.each(["မင်္ဂလာပါ။", "The plural of child is children.", "The Myanmar translation is စာအုပ်။"])(
    "accepts a short voice response with no board: %s",
    (answer) => {
      const reply = parseTutorReply(`<voice_only>${answer}</voice_only>`);
      expect(reply.scenes).toEqual([{ oral: answer, board: "" }]);
      expect(tutorSpeechChunks(reply.scenes)).toHaveLength(1);
    },
  );

  it.each([
    ["grammar", "**Formula:** Subject + be + V3"],
    ["vocabulary", "**Despite** — သော်လည်း"],
    ["correction", "Original: They was happy.\nCorrected: They were happy."],
    ["translation", "I am learning English. → အင်္ဂလိပ်စာ သင်နေပါတယ်။"],
    ["writing", "**Opening:** Thank you for writing to me."],
    ["follow-up", "**Compare:** I went yesterday. / I have been there."],
  ])("keeps the %s board on its own scene", (_kind, board) => {
    const reply = parseTutorReply(
      `<voice_only>ပထမတစ်ချက်ကို ကြည့်မယ်။</voice_only><board>${board}</board><voice_only>နောက်တစ်ချက်ကို ဆက်ကြည့်ရအောင်။</voice_only>`,
    );
    expect(reply.scenes[0].board).toBe(board);
    expect(tutorSpeechChunks(reply.scenes).map(({ scene }) => scene)).toEqual([0, 1]);
    expect(tutorSpeechChunks(reply.scenes).every(({ text }) => !text.includes(board))).toBe(true);
  });

  it("preserves plain text, legacy notes and incomplete streaming tags", () => {
    expect(parseTutorReply("**The answer** is correct.").text).toBe("**The answer** is correct.");
    expect(
      parseTutorReply("<voice_only>oral</voice_only><ui_display>board</ui_display>").scenes,
    ).toEqual([{ oral: "oral", board: "board" }]);
    expect(parseTutorReply("<voice_only>oral</voice_only><board>Active:<").scenes[0].board).toBe(
      "Active:",
    );
    expect(parseTutorReply("<voice_on").text).toBe("");
  });

  it("preserves all Burmese and mixed grammar sentences after natural splitting", () => {
    const oral =
      "ဒီမှာ Subject + Verb ကို ကြည့်ပါ။ Verb ရဲ့ V3 ပုံစံနဲ့ V-ing ကို သုံးပါတယ်။ ".repeat(14);
    const parts = tutorSpeechChunks([{ oral, board: "Formula" }]);
    expect(parts.length).toBeGreaterThan(2);
    expect(parts.every(({ text }) => text.length <= 680)).toBe(true);
    expect(parts.map(({ text }) => text).join(" ")).toBe(prepareVoxCloudScript(oral));
    expect(parts.every(({ scene }) => scene === 0)).toBe(true);
  });

  it("removes obvious contact details from provider-bound speech", () => {
    const [part] = tutorSpeechChunks([
      { oral: "Email name@example.com, phone 09123456789, site https://example.org.", board: "" },
    ]);
    expect(part.text).not.toMatch(/example|09123456789/);
    expect(part.text).toContain("ကိုယ်ရေးအချက်အလက်");
  });

  it("keeps bracketed words and grammar forms in plain spoken text while preserving the board", () => {
    const board = "Subject + [is/are] + {V-ing} (Present Continuous)";
    const reply = parseTutorReply(
      `<voice_only>ဒီမှာ (Present Continuous)၊ [Subject 1] နဲ့ {Plural Verb} ကို ကြည့်ပါ။ is/are နဲ့ V-ing ကို ရွေးပါ။ after/before၊ step-by-step နဲ့ -ed ကို သတိထားပါ။</voice_only><board>${board}</board>`,
    );
    const chunks = tutorSpeechChunks(tutorSpokenScenes(reply));
    expect(chunks.map(({ text }) => text).join(" ")).toBe(
      "ဒီမှာ Present Continuous ၊ Subject 1 နဲ့ Plural Verb ကို ကြည့်ပါ။ is or are နဲ့ Verb plus I N G ကို ရွေးပါ။ after before၊ step by step နဲ့ E D ကို သတိထားပါ။",
    );
    expect(reply.scenes[0].board).toBe(board);
  });

  it("skips symbol-only narration without affecting the following scene", () => {
    expect(
      tutorSpeechChunks([
        { oral: "(),-[]{}/", board: "" },
        { oral: "ရှင်းပြမယ်နော်။", board: "" },
      ]),
    ).toEqual([{ text: "ရှင်းပြမယ်နော်။", scene: 1, sentenceEnd: true }]);
  });
});

it("extracts complete English examples from the spoken explanation without inventing a short note", () => {
  expect(
    tutorChunkExamples(
      "ဥပမာ I get up early လို့ပြောပါ။ He gets up early. ကိုကြည့်ပါ။ Present Simple Tense ပါ။",
    ),
  ).toEqual(["I get up early", "He gets up early."]);
});

it("accepts a legacy spoken block and skips an empty spoken placeholder before it", () => {
  const reply = parseTutorReply(
    "<voice_only>[...]</voice_only><voice>Here is a usable explanation.</voice>",
  );
  expect(tutorSpeechChunks(reply.scenes)).toEqual([
    { text: "Here is a usable explanation.", scene: 1, sentenceEnd: true },
  ]);
});

it("accepts a distinct spoken explanation and keeps the original writing outline", () => {
  const outline = "**Working Abroad**\n\n1. Introduction\n2. Advantages";
  const explanation =
    "အစမှာ နိုင်ငံခြားမှာ အလုပ်လုပ်ဖို့ ဘာကြောင့် စဉ်းစားကြလဲဆိုတာ စာကြောင်းတစ်ကြောင်းနဲ့ မိတ်ဆက်ကြည့်ပါ။";
  for (const answer of [outline, `<board>${outline}</board>`]) {
    const reply = parseTutorReply(answer);
    expect(tutorSpeechChunks(tutorSpokenScenes(reply))).toEqual([]);
    expect(tutorSpokenScenes(reply, `<voice_only>${explanation}</voice_only>`)).toEqual([
      { board: outline, oral: explanation },
    ]);
    expect(
      tutorSpeechChunks(tutorSpokenScenes(reply, `<voice_only>${outline}</voice_only>`)),
    ).toEqual([]);
  }
});

it("rejects an example read in isolation and preserves scene order during recovery", () => {
  const reply = parseTutorReply(
    "<voice_only>He gets up early.</voice_only><board>Example: He gets up early.</board>" +
      "<voice_only>...</voice_only><board>Rule: Add s.</board>",
  );
  expect(tutorSpeechChunks(tutorSpokenScenes(reply))).toEqual([]);
  expect(tutorSpokenScenes(reply, "<voice_only>First point only.</voice_only>")).toEqual([]);
  expect(
    tutorSpokenScenes(
      reply,
      "<voice_only>နေ့တိုင်းလုပ်တာကို ပြောလို့ ဒီ tense ကို သုံးတယ်နော်။</voice_only>" +
        "<voice_only>He နဲ့ဆို verb ကို s ထည့်ရတယ်။</voice_only>",
    ),
  ).toEqual([
    {
      oral: "နေ့တိုင်းလုပ်တာကို ပြောလို့ ဒီ tense ကို သုံးတယ်နော်။",
      board: "Example: He gets up early.",
    },
    { oral: "He နဲ့ဆို verb ကို s ထည့်ရတယ်။", board: "Rule: Add s." },
  ]);
});
