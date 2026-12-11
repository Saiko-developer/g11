import { afterEach, expect, it, vi } from "vitest";
import { academyProgress } from "./academy-progress.server";

const section = vi.hoisted(() => vi.fn());
vi.mock("./classroom/grade12-board.server", () => ({ grade12BoardSection: section }));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  section.mockReset();
});

it("diagnoses runtime authentication failure without exposing either token", async () => {
  const token = "a".repeat(48);
  const mismatch = "b".repeat(48);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const send = (bearer: string) =>
    academyProgress(
      new Request("https://academy.example/api/academy-bridge/progress", {
        method: "POST",
        headers: { Authorization: "Bearer " + bearer },
        body: JSON.stringify({ grade: 12, unit: 2, section: "grammar" }),
      }),
    );
  vi.stubEnv("OWL_ACADEMY_BRIDGE", "false");
  expect((await send(token)).status).toBe(401);
  vi.stubEnv("OWL_ACADEMY_BRIDGE", "true");
  vi.stubEnv("OWL_WHITEBOARD_PILOT_SOURCE_TOKEN", undefined);
  expect((await send(token)).status).toBe(401);
  vi.stubEnv("OWL_WHITEBOARD_PILOT_SOURCE_TOKEN", token);
  expect((await send(mismatch)).status).toBe(401);
  expect(section).not.toHaveBeenCalled();
  expect(warn.mock.calls.map((call) => call[1])).toEqual([
    "bridge disabled",
    "source token missing or malformed",
    "source token mismatch",
  ]);
  section.mockResolvedValue([]);
  const response = await send(token);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    grade: 12,
    unit: 2,
    section: "grammar",
    registered: 0,
  });
});
