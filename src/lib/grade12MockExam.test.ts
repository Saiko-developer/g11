import { beforeEach, expect, it, vi } from "vitest";
import { grade12ExamSource } from "./grade12ExamSource.server";
import type { ExamSection, MockExamPaper } from "./mockExam";
import { answerKeyHtml } from "./examPrint";

const { rpc, generateJson, requireUser, maybeSingle, eq } = vi.hoisted(() => ({
  rpc: vi.fn(),
  generateJson: vi.fn(),
  requireUser: vi.fn(),
  maybeSingle: vi.fn(),
  eq: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc,
    from: () => {
      const query = {
        select: () => query,
        eq: (...args: unknown[]) => {
          eq(...args);
          return query;
        },
        order: () => query,
        gte: () => query,
        limit: () => query,
        maybeSingle,
      };
      return query;
    },
  }),
}));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (config: unknown) => config }));
vi.mock("@/lib/ai-json.server", () => ({ generateJson }));
vi.mock("@/lib/academy-studio-ai.server", () => ({ studioExam: async () => undefined }));
vi.mock("@/lib/exam-generation.server", () => ({
  generateExamWithFallback: async (options: unknown, validate: (paper: MockExamPaper) => MockExamPaper) => ({
    paper: validate(await generateJson(options)),
    provider: "test",
    model: "test",
  }),
}));
vi.mock("@/lib/api-guard.server", async (original) => ({
  ...(await original<typeof import("@/lib/api-guard.server")>()),
  requireUser,
}));

import { Route } from "@/routes/api/mock-exam";

const { GET: get, POST: post } = (
  Route as unknown as {
    server: { handlers: Record<"GET" | "POST", (args: { request: Request }) => Promise<Response>> };
  }
).server.handlers;

beforeEach(() => {
  vi.resetAllMocks();
  requireUser.mockResolvedValue({ userId: "student" });
  maybeSingle.mockResolvedValue({ data: null, error: null });
  rpc.mockResolvedValue({ data: { role: "teacher", limit: 4, used: 1 }, error: null });
});

function generate(sections: string[], token = "test-token") {
  return post({
    request: new Request("https://school.example/api/mock-exam", {
      method: "POST",
      headers: { Authorization: token ? `Bearer ${token}` : "" },
      body: JSON.stringify({ grade: 12, units: [1], sections, fresh: true }),
    }),
  });
}

it("has textbook reading sources for every Grade 12 unit and enough original verse", () => {
  const source = grade12ExamSource(Array.from({ length: 12 }, (_, i) => i + 1));
  expect(source.readings).toHaveLength(12);
  expect(source.readings.every(({ passage }) => passage.length > 400)).toBe(true);
  expect(source.poems.map(({ title }) => title)).toEqual([
    "The Quiet Life",
    "The Road Not Taken",
    "Windy Nights",
  ]);
});

it("builds and records a Grade 12 mock paper using the selected textbook reading and verse", async () => {
  const source = grade12ExamSource([1]);
  const passage = source.readings[0].passage;
  const answerItems = Array.from({ length: 5 }, (_, i) => ({
    number: i,
    question: `Reading question ${i + 1}?`,
    answer: "A complete answer.",
    sourceUnit: 1,
    sourceEvidence: passage.split(/\s+/).slice(0, 8).join(" "),
  }));
  const common = { title: "", instructions: "", marks: 0 };
  const sections: ExamSection[] = [
    { ...common, id: "IV", type: "poetry", poemTitle: "", partA: [], partB: answerItems },
    {
      ...common,
      id: "V",
      type: "passage",
      passage: "[TEXTBOOK]",
      partA: answerItems.map((item) => ({ ...item, sentence: "Complete this ______." })),
      partB: answerItems.map((item) => ({ ...item })),
    },
    {
      ...common,
      id: "IX",
      type: "writing",
      maxWords: 300,
      prompts: ["Topic A", "Topic B", "Topic C"],
      sampleAnswers: ["Essay A.", "Essay B.", "Essay C."],
    },
  ];
  generateJson.mockResolvedValue({ title: "Practice paper", sections });
  const paperId = "12345678-0000-4000-8000-000000000000";
  maybeSingle.mockResolvedValue({
    data: { id: paperId, created_at: "2026-12-01T09:00:00Z" },
    error: null,
  });
  const response = await generate(["IV", "V", "IX"]);
  expect(response.status).toBe(200);
  const { paper, paperId: recordedId } = (await response.json()) as {
    paper: MockExamPaper;
    paperId: string;
  };
  expect(recordedId).toBe(paperId);
  expect(paper).toMatchObject({ grade: 12, units: [1], totalMarks: 35, durationMinutes: 40 });
  expect(paper.configKey).toBe("g12-v2|1|IV,V,IX|10");
  const [poetry, reading, essay] = paper.sections;
  if (poetry.type !== "poetry" || reading.type !== "passage" || essay.type !== "writing")
    throw new Error("Unexpected exam sections");
  expect(poetry.partA).toHaveLength(5);
  expect(poetry.partB[4].question).toMatch(/^What do these lines mean\?\n[^\n]+\n[^\n]+$/);
  expect(poetry.partB[4].number).toBe(10);
  expect(reading.passage.length).toBeGreaterThan(400);
  expect(passage.startsWith(reading.passage)).toBe(true);
  expect(essay.maxWords).toBe(500);
  expect(answerKeyHtml(paper)).toContain("Grade 12 English");
  expect(generateJson).toHaveBeenCalledWith(
    expect.objectContaining({
      system: expect.stringMatching(/Grade 12 English[\s\S]+Good Manners[\s\S]+grade12_textbook/),
    }),
  );
  expect(rpc).toHaveBeenCalledWith(
    "record_exam_generation",
    expect.objectContaining({ _unit: 1, _paper: expect.objectContaining({ grade: 12 }) }),
  );
});

it("requires sign-in before generation or use of the shared quota", async () => {
  expect((await generate(["I"], "")).status).toBe(401);
  expect(rpc).not.toHaveBeenCalled();
  expect(generateJson).not.toHaveBeenCalled();
});

it("reopens an older account paper by its ID even when the exam-generation quota is exhausted", async () => {
  const paperId = "aaaaaaaa-0000-4000-8000-000000000000";
  const paper = { title: "Original paper", sections: [{ id: "I" }] };
  rpc.mockResolvedValue({ data: { role: "student", limit: 1, used: 1 }, error: null });
  maybeSingle.mockResolvedValue({
    data: { id: paperId, paper, created_at: "2025-04-05T09:00:00Z" },
    error: null,
  });
  const request = new Request(`https://school.example/api/mock-exam?paperId=${paperId}`, {
    headers: { Authorization: "Bearer token" },
  });
  const response = await get({ request });
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await response.json()).toMatchObject({
    paperId,
    paper,
    createdAt: "2025-04-05T09:00:00Z",
  });
  expect(eq).toHaveBeenCalledWith("id", paperId);
  expect(eq).toHaveBeenCalledWith("user_id", "student");
  expect(generateJson).not.toHaveBeenCalled();
  expect(rpc.mock.calls.map(([name]) => name)).toEqual(["exam_quota"]);
  maybeSingle.mockResolvedValue({ data: null, error: null });
  expect((await get({ request })).status).toBe(404);
});

it("stores topic names only on newly generated Section III papers", async () => {
  generateJson.mockResolvedValue({
    title: "Grammar practice",
    sections: [
      {
        id: "III",
        title: "Sentence Transformation",
        type: "transformation",
        marks: 10,
        instructions: "Use the answer word in brackets.",
        items: Array.from({ length: 10 }, (_, i) => ({
          number: i + 1,
          sentence: `${i + 1}. You are allowed to go out. [Use 'can']`,
          instruction: "Use 'can'",
          answer: "You can go out.",
        })),
      },
    ],
  });
  const response = await generate(["III"]);
  expect(response.status).toBe(200);
  const { paper } = await response.json();
  expect(paper.sections[0].instructions).toBe("Rewrite each item using the grammar topic shown.");
  expect(paper.sections[0].items[0]).toMatchObject({
    sentence: "You are allowed to go out.",
    instruction: "Modal verbs",
    answer: "You can go out.",
  });
  expect(rpc).toHaveBeenCalledWith(
    "record_exam_generation",
    expect.objectContaining({ _paper: expect.objectContaining({ sections: paper.sections }) }),
  );
  expect(generateJson).toHaveBeenCalledWith(
    expect.objectContaining({
      system: expect.stringContaining('Set "instruction" to exactly one of these topic names'),
    }),
  );
});
