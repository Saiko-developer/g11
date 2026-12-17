import { simulateReadableStream } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import type { LanguageModelV3StreamPart } from "@ai-sdk/provider";
import { beforeEach, expect, it, vi } from "vitest";
import { Route } from "./chat";

const mocks = vi.hoisted(() => ({ model: vi.fn(), ticket: vi.fn(), prewarm: vi.fn() }));
vi.mock("@/lib/ai-gateway.server", () => ({
  getCostOptimizedChatModel: mocks.model,
  DEFAULT_LOVABLE_CHAT_MODEL: "test-model",
  DEFAULT_GEMINI_FALLBACK_MODEL: "gemini-2.5-flash",
}));
vi.mock("@/lib/ai-provider.server", () => ({ hasAiProvider: () => true }));
vi.mock("@/lib/ai-credit.server", () => ({
  creditGuardEnabled: () => true,
  withAiCredit: (_request: Request, _kind: string, action: () => unknown) => action(),
}));
vi.mock("@/lib/account-access.server", () => ({ requireActiveAccount: async () => null }));
vi.mock("@/lib/api-guard.server", async (original) => ({
  ...(await original<typeof import("@/lib/api-guard.server")>()),
  requireUser: async () => ({ userId: "student" }),
}));
vi.mock("@/lib/tutor/voice.server", () => ({ issueTutorVoiceTicket: mocks.ticket, tutorVoiceRequest: mocks.prewarm }));

const dialogue = "<voice_only>Here is the rule.</voice_only><board>Subject + be + V3</board>";
const testTicket = { id: "reply", chunks: [{ scene: 0, token: "signed" }] };
const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};
const createModel = (text: string | string[], recovered?: string) =>
  new MockLanguageModelV3({
    doGenerate:
      recovered === undefined
        ? undefined
        : {
            content: [{ type: "text", text: recovered }],
            finishReason: { unified: "stop", raw: undefined },
            usage,
            warnings: [],
          },
    doStream: {
      stream: simulateReadableStream<LanguageModelV3StreamPart>({
        chunks: [
          { type: "text-start", id: "block" },
          ...(typeof text === "string" ? [text] : text).map((delta): LanguageModelV3StreamPart => ({ type: "text-delta", id: "block", delta })),
          { type: "text-end", id: "block" },
          {
            type: "finish",
            finishReason: { unified: "stop", raw: undefined },
            usage,
          },
        ],
      }),
    },
  });

const invoke = (body: object) => {
  const server = Route.options.server as unknown as {
    handlers: { POST(input: { request: Request }): Promise<Response> };
  };
  return server.handlers.POST({
    request: new Request("https://test.example/api/chat", {
      method: "POST",
      headers: { Authorization: "Bearer session" },
      body: JSON.stringify({
        messages: [
          {
            id: "question",
            role: "user",
            parts: [{ type: "text", text: "Explain passive voice." }],
          },
        ],
        ...body,
      }),
    }),
  });
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.ticket.mockResolvedValue({ ticket: testTicket });
});

it("streams the board and the signed voice data from one model response", async () => {
  const model = createModel(dialogue);
  mocks.model.mockReturnValue(model);
  const response = await invoke({ mode: "voice", adaptiveTutor: true });
  const stream = await response.text();
  expect(stream).toContain("Subject + be + V3");
  expect(stream).toContain('"type":"data-tutor-voice"');
  expect(stream).toContain('"token":"signed"');
  expect(mocks.ticket).toHaveBeenCalledWith("student", dialogue, undefined, expect.objectContaining({ id: expect.any(String), exp: expect.any(Number) }));
  expect(model.doStreamCalls).toHaveLength(1);
  expect(model.doGenerateCalls).toHaveLength(0);
  expect(JSON.stringify(model.doStreamCalls[0].prompt)).not.toContain(
    "Tags must be written exactly",
  );
  expect(JSON.stringify(model.doStreamCalls[0].prompt)).toContain("exact full English example");
  expect(JSON.stringify(model.doStreamCalls[0].prompt)).toContain("Hands-Free Voice Mode");
  expect(JSON.stringify(model.doStreamCalls[0].prompt)).toContain("at most three short notes");
  expect(JSON.stringify(model.doStreamCalls[0].prompt)).toContain(
    "A written-only answer cannot satisfy a voice request",
  );
  expect(JSON.stringify(model.doStreamCalls[0].prompt)).toContain(
    "Never use the board as a transcript",
  );
  expect(JSON.stringify(model.doStreamCalls[0].prompt)).toContain(
    "Inside voice blocks, write plain speech",
  );
});

it("recovers narration once for a screen-only answer and keeps the streamed board intact", async () => {
  const outline = "<board>Essay outline: working abroad</board>";
  const explanation = "<voice_only>အစမှာ စာဖတ်သူ စိတ်ဝင်စားအောင် မိတ်ဆက်ကြည့်ပါ။</voice_only>";
  const model = createModel(outline, explanation);
  mocks.model.mockReturnValue(model);
  mocks.ticket.mockResolvedValueOnce({ reason: "textOnly" });

  const stream = await (await invoke({ mode: "voice", adaptiveTutor: true })).text();
  expect(stream).toContain(outline);
  expect(stream).not.toContain(explanation);
  expect(stream).toContain('"type":"data-tutor-voice"');
  expect(model.doStreamCalls).toHaveLength(1);
  expect(model.doGenerateCalls).toHaveLength(1);
  expect(JSON.stringify(model.doGenerateCalls[0].prompt)).toContain(
    "Inside voice blocks, write plain speech",
  );
  expect(mocks.ticket.mock.calls).toEqual([
    ["student", outline, undefined, expect.objectContaining({ id: expect.any(String), exp: expect.any(Number) })],
    ["student", outline, explanation],
  ]);
});

it("keeps standard text and shared pop-up calls on their existing response paths", async () => {
  const model = createModel("Plain English reply.");
  mocks.model.mockReturnValue(model);
  const text = await invoke({ mode: "text", adaptiveTutor: true });
  expect(await text.text()).not.toContain("data-tutor-voice");
  expect(JSON.stringify(model.doStreamCalls[0].prompt)).toContain("without XML tags");
  const popupModel = createModel("Legacy response.");
  mocks.model.mockReturnValue(popupModel);
  const popup = await invoke({ mode: "voice" });
  expect(await popup.text()).not.toContain("data-tutor-voice");
  expect(JSON.stringify(popupModel.doStreamCalls[0].prompt)).not.toContain(
    "Never use the board as a transcript",
  );
  expect(mocks.ticket).not.toHaveBeenCalled();
});

it.each(["disabled", "database unavailable"])(
  "keeps the full text and reports voice unavailable when the voice backend is %s",
  async (cause) => {
    mocks.model.mockReturnValue(createModel(dialogue));
    if (cause === "disabled") mocks.ticket.mockResolvedValue({ reason: "unconfigured" });
    else mocks.ticket.mockRejectedValue(new Error("private database detail"));

    const response = await invoke({ mode: "voice", adaptiveTutor: true });
    const stream = await response.text();
    expect(stream).toContain("Here is the rule.");
    const reason = cause === "disabled" ? "unconfigured" : "temporary";
    expect(stream).toContain(
      `"type":"data-tutor-voice-status","data":{"state":"unavailable","reason":"${reason}"}`,
    );
    expect(stream).not.toContain('"type":"data-tutor-voice"');
    expect(stream).not.toContain("private database detail");
  },
);

it("uses the original Grade 12 Popup voice teaching rules for Tutor voice only", async () => {
  const model = createModel(dialogue);
  mocks.model.mockReturnValue(model);
  await (await invoke({ mode: "voice", adaptiveTutor: true, grade: 12, lessonContext: "Unit 3 source", currentQuestion: "Exercise C question 3" })).text();
  const prompt = JSON.stringify(model.doStreamCalls[0].prompt);
  expect(prompt).toContain("Grade 12");
  expect(prompt).toContain("Use curriculum headings only as an index");
  expect(prompt).toContain("Unit 3 source");
  expect(prompt).toContain("Exercise C question 3");
  expect(model.doGenerateCalls).toHaveLength(0);
});

it("streams the first closed spoken block with the same reply identity as the final ticket", async () => {
  const first = "<voice_only>ပထမ အချက်ကို ရှင်းပြမယ်။</voice_only>";
  const answer = first + "<voice_only>ဒုတိယ အချက်ကို ရှင်းပြမယ်။</voice_only>";
  mocks.model.mockReturnValue(createModel([first, "<voice_only>", "ဒုတိယ အချက်ကို ရှင်းပြမယ်။</voice_only>"]));
  mocks.prewarm.mockResolvedValue(new Response(null, { status: 202 }));
  const stream = await (await invoke({ mode: "voice", adaptiveTutor: true })).text();
  expect(stream).toContain('"type":"data-tutor-voice-prefix"');
  expect(stream).toContain('"transient":true');
  expect(mocks.ticket).toHaveBeenCalledWith("student", first, undefined, expect.any(Object));
  expect(mocks.ticket).toHaveBeenCalledWith("student", answer, undefined, expect.any(Object));
  expect(mocks.ticket.mock.calls[0][3]).toEqual(mocks.ticket.mock.calls[1][3]);
  expect(mocks.prewarm).not.toHaveBeenCalled();
});


it("uses Grade 12 instructions and the supplied lesson for a text Tutor request", async () => {
  const model = createModel("This is a text answer.");
  mocks.model.mockReturnValue(model);
  await (await invoke({ mode: "text", adaptiveTutor: true, grade: 12, lessonContext: "Good Manners, Unit 1 " + "x".repeat(9000) + "Later textbook evidence", sectionContent: "Visible Grade 12 exercise" })).text();
  const prompt = JSON.stringify(model.doStreamCalls[0].prompt);
  expect(prompt).toContain("Grade 12");
  expect(prompt).not.toContain("Grade 10");
  expect(prompt).toContain("Good Manners, Unit 1");
  expect(prompt).toContain("Later textbook evidence");
  expect(prompt).toContain("Visible Grade 12 exercise");
});
