import { afterEach, expect, it, vi } from "vitest";
import { studioExam } from "./academy-studio-ai.server";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("uses the authenticated Studio service and leaves Academy free to fall back on outage", async () => {
  const token = "a".repeat(48);
  const body = { system: "Exam instructions", prompt: "Exam source" };
  const fetchStudio = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        id: "12345678-1111-4111-8111-123456789012",
        operation: "exam.generate",
        provider: "Studio Gemini",
        model: "direct",
        result: { sections: [] },
      }),
    )
    .mockRejectedValue(Error("Studio unavailable"));
  vi.stubGlobal("fetch", fetchStudio);
  vi.stubEnv("OWL_ACADEMY_BRIDGE", "false");
  expect(await studioExam("exam.generate", body)).toBeNull();
  expect(fetchStudio).not.toHaveBeenCalled();
  vi.stubEnv("OWL_ACADEMY_BRIDGE", "true");
  vi.stubEnv("OWL_WHITEBOARD_PILOT_STUDIO_ORIGIN", "https://studio.example");
  vi.stubEnv("OWL_WHITEBOARD_PILOT_READ_TOKEN", token);
  expect(await studioExam("exam.generate", body)).toMatchObject({ result: { sections: [] } });
  expect(fetchStudio).toHaveBeenCalledWith(
    expect.any(URL),
    expect.objectContaining({
      redirect: "error",
      headers: expect.objectContaining({ Authorization: "Bearer " + token }),
    }),
  );
  expect(await studioExam("exam.generate", body)).toBeNull();
});
