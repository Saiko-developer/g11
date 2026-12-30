import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), requireUser: vi.fn(), grade: vi.fn(), adminFrom: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => options }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc: mocks.rpc, from: mocks.from }) }));
vi.mock("@/lib/api-guard.server", () => ({ requireUser: mocks.requireUser, untrusted: () => "", cleanLine: () => "" }));
vi.mock("@/lib/ai-credit.server", () => ({ withAiCredit: (_request: Request, _operation: string, fn: () => unknown) => fn() }));
vi.mock("@/lib/account-access.server", () => ({ requireActiveAccount: async () => null }));
vi.mock("@/lib/grade-paper.server", () => ({ gradePaper: mocks.grade }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mocks.adminFrom } }));

import { Route as ExamRoute } from "@/routes/api/mock-exam";
import { Route as GradeRoute } from "@/routes/api/grade-exam";
import { examQuestions } from "@/lib/saved-exams";
import type { MockExamPaper } from "@/lib/mockExam";

const id = "aaaaaaaa-0000-4000-8000-000000000000";
const full: MockExamPaper = { title: "Security fixture", unit: 1, unitTopics: "", totalMarks: 1, durationMinutes: 60,
  sections: [{ id: "I", title: "Fill", marks: 1, type: "fill", instructions: "Complete", items: [{ number: 1, sentence: "A ___", answer: "secret answer" }] }] };
type Handler = (args: { request: Request }) => Promise<Response>;
const exam = (ExamRoute as unknown as { server: { handlers: { GET: Handler; POST: Handler } } }).server.handlers;
const grade = (GradeRoute as unknown as { server: { handlers: { POST: Handler } } }).server.handlers.POST;
const request = (path: string, body?: object) => new Request(`http://localhost${path}`, {
  headers: { authorization: "Bearer test-token", "content-type": "application/json" },
  ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireUser.mockResolvedValue({ userId: "owner" });
});

describe("mock-exam answer protection", () => {
  it("returns only database-redacted questions for a locked saved exam", async () => {
    mocks.rpc.mockImplementation(async (name: string) => name === "exam_quota"
      ? { data: { role: "student", limit: 2 }, error: null }
      : { data: [{ id, paper: examQuestions(full), created_at: new Date().toISOString(), answersUnlocked: false }], error: null });
    const response = await exam.GET({ request: request(`/api/mock-exam?paperId=${id}`) });
    const data = await response.json();
    expect(response.status).toBe(200);
    expect(data.answersUnlocked).toBe(false);
    expect(JSON.stringify(data)).not.toContain("secret answer");
    expect(mocks.rpc).toHaveBeenCalledWith("mock_exam_papers", { p_id: id, p_limit: 1 });
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("does not bypass the gate when reopening through POST", async () => {
    mocks.rpc.mockImplementation(async (name: string) => name === "exam_quota"
      ? { data: { role: "student", limit: 2, used: 0 }, error: null }
      : { data: [{ id, paper: examQuestions(full), answersUnlocked: false }], error: null });
    const response = await exam.POST({ request: request("/api/mock-exam", { unit: 1, grade: 12, sections: ["I"] }) });
    expect(JSON.stringify(await response.json())).not.toContain("secret answer");
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("returns 404 when the owner-scoped database read cannot access a paper", async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null });
    expect((await exam.GET({ request: request(`/api/mock-exam?paperId=${id}`) })).status).toBe(404);
  });

  it("preserves answers when the database confirms the unlock", async () => {
    mocks.rpc.mockResolvedValue({ data: [{ id, paper: full, answersUnlocked: true }], error: null });
    const data = await (await exam.GET({ request: request(`/api/mock-exam?paperId=${id}`) })).json();
    expect(data.answersUnlocked).toBe(true);
    expect(data.paper.sections[0].items[0].answer).toBe("secret answer");
  });

  it("grades the owned server paper without downloading the key first, then verifies submission", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ id: "owner" })));
    const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: { paper: full }, error: null }) };
    const upsert = vi.fn().mockResolvedValue({ error: null });
    mocks.adminFrom.mockImplementation((table: string) => table === "exam_generations" ? query : { upsert });
    mocks.grade.mockResolvedValue({ score: 1 });
    const response = await grade({ request: request("/api/grade-exam", { paperId: id, paper: { title: "tampered" }, images: ["data:image/jpeg;base64,YQ=="] }) });
    expect(response.status).toBe(200);
    expect(query.eq).toHaveBeenCalledWith("user_id", "owner");
    expect(mocks.grade).toHaveBeenCalledWith(full, ["data:image/jpeg;base64,YQ=="]);
    expect(upsert).toHaveBeenCalledWith({ paper_id: id, user_id: "owner" }, { onConflict: "paper_id", ignoreDuplicates: true });
    vi.unstubAllGlobals();
  });

  it("cannot mark another owner's paper or create a verification receipt", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ id: "owner" })));
    mocks.adminFrom.mockReturnValue({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) });
    const response = await grade({ request: request("/api/grade-exam", { paperId: id, images: ["data:image/jpeg;base64,YQ=="] }) });
    expect(response.status).toBe(404);
    expect(mocks.grade).not.toHaveBeenCalled();
    expect(mocks.adminFrom).not.toHaveBeenCalledWith("mock_exam_verified_submissions");
    vi.unstubAllGlobals();
  });
});