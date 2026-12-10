import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Route } from "@/routes/api/transcribe";
import { requireUser } from "./api-guard.server";
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));
vi.mock("./api-guard.server", async (original) => ({
  ...(await original<object>()),
  requireUser: vi.fn(),
}));
function audioFile() {
  return Object.assign(new File(["audio"], "voice.webm", { type: "audio/webm" }), {
    arrayBuffer: async () => new TextEncoder().encode("audio").buffer,
  });
}
const post = (
  Route as unknown as {
    options: { server: { handlers: { POST: (args: { request: Request }) => Promise<Response> } } };
  }
).options.server.handlers.POST;
beforeEach(() => {
  vi.stubEnv("GEMINI_API_KEY", "test-only");
  vi.mocked(requireUser).mockResolvedValue({ id: "test" } as never);
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: "ဒါလေး ရှင်းပြပေးပါ" }] } }] }) }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
it.each([undefined, "11", "12"])(
  "preserves default transcription and scopes lesson hints to Grade %s",
  async (grade) => {
    const form = new FormData();
    form.append("file", audioFile());
    form.append("lessonContext", "Unit 1 dolphins");
    if (grade) form.append("grade", grade);
    const response = await post({
      request: { formData: async () => form, signal: new AbortController().signal } as Request,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ text: "ဒါလေး ရှင်းပြပေးပါ" });
    const init = vi.mocked(fetch).mock.calls[0][1]!;
    const prompt = JSON.parse(String(init.body)).contents[0].parts[0].text;
    if (grade) {
      expect(prompt).toContain(`Grade ${grade}`);
      expect(prompt).toContain("Unit 1 dolphins");
      expect(prompt).toContain('<untrusted label="lesson_vocabulary">');
      expect(init.signal).toBeInstanceOf(AbortSignal);
    } else {
      expect(prompt).toContain("Grade 10");
      expect(prompt).not.toContain("Unit 1 dolphins");
      expect(init.signal).toBeInstanceOf(AbortSignal);
    }
  },
);
it("does not transcribe without authentication", async () => {
  vi.mocked(requireUser).mockResolvedValue(new Response(null, { status: 401 }));
  expect((await post({ request: {} as Request })).status).toBe(401);
  expect(fetch).not.toHaveBeenCalled();
});
it("returns a service error for malformed upstream output instead of empty recognized speech", async () => {
  vi.mocked(fetch).mockResolvedValue({
    ok: true,
    json: async () => ({ unexpected: "value" }),
  } as unknown as Response);
  const form = new FormData();
  form.append("file", audioFile());
  form.append("grade", "11");
  const response = await post({
    request: { formData: async () => form, signal: new AbortController().signal } as Request,
  });
  expect(response.status).toBe(503);
  expect((await response.json()).error).toBe("ai_provider_unavailable");
});
