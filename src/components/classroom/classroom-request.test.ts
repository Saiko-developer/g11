import { afterEach, expect, it, vi } from "vitest";
import { classroomRequest } from "./useClassroom";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it("waits for another worker's clip and never treats a pending JSON response as audio", async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ pending: true }, { status: 202 }))
      .mockResolvedValueOnce(new Response("wave", { headers: { "Content-Type": "audio/wav" } })),
  );
  const pending = classroomRequest(10, { action: "audio", cursor: 0 });
  await vi.advanceTimersByTimeAsync(2000);
  expect((await pending).headers.get("Content-Type")).toBe("audio/wav");
  expect(fetch).toHaveBeenCalledTimes(2);
});
it("Pause cancels the wait instead of polling forever", async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json({ pending: true }, { status: 202 })),
  );
  const controller = new AbortController();
  const pending = classroomRequest(10, { action: "audio", cursor: 0 }, controller.signal);
  const rejected = expect(pending).rejects.toThrow();
  await vi.advanceTimersByTimeAsync(1);
  controller.abort();
  await rejected;
  await vi.advanceTimersByTimeAsync(10000);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("stops pending playback after two minutes with a useful message", async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ pending: true }, { status: 202 })),
  );
  const pending = classroomRequest(10, { action: "audio", cursor: 0 });
  const rejected = expect(pending).rejects.toThrow("ခဏနားပြီး ပြန်စမ်းပါ");
  await vi.advanceTimersByTimeAsync(120000);
  await rejected;
  const calls = vi.mocked(fetch).mock.calls.length;
  await vi.advanceTimersByTimeAsync(10000);
  expect(fetch).toHaveBeenCalledTimes(calls);
});

const bridgeFailure = () => new Response(
  "Dev server returned 503 for POST /api/classroom before the app handler ran. This is usually a Vite build/transform error.",
  { status: 503 },
);

it.each(["audio", "warm_audio"])("recovers %s from a temporary pre-handler preview refusal", async (action) => {
  vi.useFakeTimers();
  const fetchMock = vi.fn().mockResolvedValueOnce(bridgeFailure())
    .mockResolvedValueOnce(new Response("mp3", { headers: { "Content-Type": "audio/mpeg" } }));
  vi.stubGlobal("fetch", fetchMock);
  const pending = classroomRequest(12, { action, cursor: 0 });
  await vi.advanceTimersByTimeAsync(2000);
  expect((await pending).headers.get("Content-Type")).toBe("audio/mpeg");
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("stops after two preview retries instead of hiding a persistent failure", async () => {
  vi.useFakeTimers();
  const fetchMock = vi.fn(async () => bridgeFailure());
  vi.stubGlobal("fetch", fetchMock);
  const rejected = expect(classroomRequest(12, { action: "audio" })).rejects.toThrow();
  await vi.advanceTimersByTimeAsync(6000);
  await rejected;
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

it.each(["save", "ask", "approve", "prepare"])("never automatically replays %s", async (action) => {
  const fetchMock = vi.fn(async () => bridgeFailure());
  vi.stubGlobal("fetch", fetchMock);
  await expect(classroomRequest(12, { action })).rejects.toThrow();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it.each([402, 429, 503])("does not retry a handler/provider failure with status %s", async (status) => {
  const fetchMock = vi.fn(async () => Response.json({ message: "Provider unavailable" }, { status }));
  vi.stubGlobal("fetch", fetchMock);
  await expect(classroomRequest(12, { action: "audio" })).rejects.toThrow("Provider unavailable");
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("Pause cancels a preview retry before a second request", async () => {
  vi.useFakeTimers();
  const fetchMock = vi.fn(async () => bridgeFailure());
  vi.stubGlobal("fetch", fetchMock);
  const controller = new AbortController();
  const rejected = expect(classroomRequest(12, { action: "audio" }, controller.signal)).rejects.toThrow("Paused");
  await vi.advanceTimersByTimeAsync(1000);
  controller.abort(new Error("Paused"));
  await rejected;
  await vi.advanceTimersByTimeAsync(10000);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
