import { describe, expect, it } from "vitest";
import {
  parseTutorReply,
  tutorChunkExamples,
  tutorNarrationFallback,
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

it("keeps teaching prose available for speech while skipping fenced code and tables", () => {
  const text =
    "## Present Simple\nThe rule describes habits.\n```js\nconst hidden = 1;\n```\n| Column | Value |\n- He plays football.";
  expect(tutorNarrationFallback(text, [])[0]).toEqual({
    oral: "Present Simple။ The rule describes habits. He plays football.",
    board: text,
  });
});

it.each([
  "Email name@example.com.",
  "My address is a private place.",
  "Call 09123456789.",
  "Student ID: A234.",
])("does not narrate untagged text with recognizable private details: %s", (text) => {
  expect(tutorNarrationFallback(text, [])[0].oral).toBe("");
});
