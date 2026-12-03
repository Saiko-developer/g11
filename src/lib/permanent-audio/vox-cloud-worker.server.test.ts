import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { workOneVoxCloudJob } from "./vox-cloud-worker.server";
import { VoxCloudError, VoxCloudLengthError } from "./vox-cloud-api.server";
import { syntheticWav } from "./test-wav";

const mock = vi.hoisted(() => ({
  rpc: vi.fn(),
  stored: vi.fn(),
  upload: vi.fn(),
  generate: vi.fn(),
  referenceUpload: vi.fn(),
  event: vi.fn(),
  splitRows: vi.fn(),
  control: vi.fn(),
}));
vi.mock("./catalog.server", () => ({
  findAudioClip: async () => ({ id: "clip", script_hash: "hash", text: "Compiled", grade: 10, unit: 1, section: "grammar" }),
}));
vi.mock("./store.server", () => ({
  rpc: mock.rpc,
  stored: mock.stored,
  upload: mock.upload,
  version: async () => ({
    id: "version",
    script_hash: "hash",
    script_text: "သိမ်းထားသော စာသား။ [V-ing] ကို ဖတ်ပါ။",
  }),
  event: mock.event,
  audioDb: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: mock.splitRows,
          single: mock.control,
          maybeSingle: async () => ({ data: { vox_cloud_settings: { dailyRequestLimit: 0 } } }),
        }),
      }),
    }),
    storage: { from: () => ({ remove: async () => ({ error: null }) }) },
  }),
}));
vi.mock(import("./vox-cloud-api.server"), async (original) => ({
  ...(await original()),
  generateVoxCloudAudio: mock.generate,
  uploadVoxReference: mock.referenceUpload,
}));
beforeEach(() => {
  vi.resetAllMocks();
  mock.event.mockResolvedValue(undefined);
  mock.splitRows.mockResolvedValue({ data: [] });
  mock.control.mockResolvedValue({ data: { vox_cloud_settings: {
    fixedBackgroundBatch: { versions: ["version"] },
  } } });
  mock.rpc.mockImplementation(async (name) =>
    name === "lesson_mp3_vox_cloud_claim"
      ? [
          {
            id: "job",
            clip_id: "clip",
            version_id: "version",
            token: "fence",
            allow_generation: true,
            attempts: 1,
          },
        ]
      : true,
  );
});
afterEach(() => vi.useRealTimers());

it("retries a definite busy response, uses the latest script and writes one pending MP3", async () => {
  vi.useFakeTimers();
  mock.generate
    .mockRejectedValueOnce(new VoxCloudError("busy", true, 2))
    .mockResolvedValueOnce(syntheticWav());
  const result = workOneVoxCloudJob(["clip"]);
  await vi.runAllTimersAsync();
  await expect(result).resolves.toMatchObject({ state: "pending", version: "version" });
  expect(mock.generate).toHaveBeenCalledTimes(2);
  expect(mock.rpc).toHaveBeenCalledWith("lesson_mp3_vox_cloud_reserve", {
    p_job: "job",
    p_token: "fence",
    p_daily: null,
  });
  expect(mock.generate.mock.calls[0][0]).toContain("သိမ်းထားသော စာသား။ Verb plus I N G");
  expect(mock.upload.mock.calls.filter(([, , type]) => type === "audio/mpeg")).toHaveLength(1);
  expect(
    mock.rpc.mock.calls
      .filter(([name]) => name === "lesson_mp3_vox_cloud_step")
      .map(([, args]) => args.p_patch.progress),
  ).toEqual([90, 92, 97, 99, 100]);
  expect(mock.rpc).toHaveBeenLastCalledWith(
    "lesson_mp3_vox_cloud_step",
    expect.objectContaining({
      p_token: "fence",
      p_patch: expect.objectContaining({ status: "pending", progress: 100 }),
    }),
  );
});

it("stops after an ambiguous failure without resubmitting or writing audio", async () => {
  mock.generate.mockRejectedValueOnce(new Error("connection reset after submit"));
  await expect(workOneVoxCloudJob()).resolves.toMatchObject({ state: "failed" });
  expect(mock.generate).toHaveBeenCalledTimes(1);
  expect(mock.upload).not.toHaveBeenCalled();
  expect(mock.rpc).toHaveBeenLastCalledWith(
    "lesson_mp3_vox_cloud_step",
    expect.objectContaining({
      p_patch: expect.objectContaining({ status: "failed" }),
    }),
  );
});

it("reuses stored audio on Resume without opening a cloud request", async () => {
  mock.rpc.mockImplementation(async (name) =>
    name === "lesson_mp3_vox_cloud_claim"
      ? [
          {
            id: "job",
            clip_id: "clip",
            version_id: "version",
            token: "fence",
            allow_generation: false,
          },
        ]
      : true,
  );
  mock.stored.mockImplementation(async (path: string) =>
    path.endsWith("/part-0.wav") ? syntheticWav() : null,
  );
  await expect(workOneVoxCloudJob()).resolves.toMatchObject({ state: "pending" });
  expect(mock.generate).not.toHaveBeenCalled();
});

it("splits a provider-rejected part, remembers that split, and reuses saved children", async () => {
  let attempts = 1;
  mock.rpc.mockImplementation(async (name) =>
    name === "lesson_mp3_vox_cloud_claim"
      ? [
          {
            id: "job",
            clip_id: "clip",
            version_id: "version",
            token: "fence",
            attempts,
            allow_generation: true,
          },
        ]
      : true,
  );
  const cached = new Map<string, Uint8Array>();
  mock.stored.mockImplementation(async (path) => cached.get(path));
  mock.upload.mockImplementation(async (path, bytes) => {
    cached.set(path, bytes);
  });
  mock.generate
    .mockRejectedValueOnce(new VoxCloudLengthError("too long"))
    .mockResolvedValueOnce(syntheticWav())
    .mockRejectedValueOnce(new Error("network failure"));
  await expect(workOneVoxCloudJob()).resolves.toMatchObject({ state: "failed" });
  const detail = mock.event.mock.calls.find(([, kind]) => kind === "vox_cloud_split")?.[2];
  expect(detail).toMatch(/\/0$/);
  expect([...cached.keys()][0]).toMatch(/part-0-0.wav$/);

  attempts++;
  mock.splitRows.mockResolvedValue({ data: [{ detail }] });
  mock.generate.mockClear().mockResolvedValueOnce(syntheticWav());
  await expect(workOneVoxCloudJob()).resolves.toMatchObject({ state: "pending" });
  expect(mock.generate).toHaveBeenCalledTimes(1);
  expect(mock.generate.mock.calls[0][0]).toContain("Verb plus I N G");
});

it("guides the next script part with speech from the first part", async () => {
  const reference = { path: "/tmp/gradio/synthetic.wav", meta: { _type: "gradio.FileData" } };
  mock.referenceUpload.mockResolvedValue(reference);
  mock.generate
    .mockRejectedValueOnce(new VoxCloudLengthError("too long"))
    .mockResolvedValueOnce(syntheticWav(3))
    .mockResolvedValueOnce(syntheticWav(3));
  await expect(workOneVoxCloudJob()).resolves.toMatchObject({ state: "pending" });
  expect(mock.referenceUpload).toHaveBeenCalledTimes(1);
  expect(mock.referenceUpload.mock.calls[0][1]).toBe("wav");
  expect(mock.generate.mock.calls[1][2]).toBeNull();
  expect(mock.generate.mock.calls[2][2]).toEqual(reference);
});

it("keeps saved parts and skips final MP3 upload when the lease expires during encoding", async () => {
  const original = mock.rpc.getMockImplementation()!;
  mock.rpc.mockImplementation(async (name, args) =>
    name === "lesson_mp3_vox_cloud_step" && args.p_patch.progress === 97
      ? false
      : original(name, args),
  );
  mock.generate.mockResolvedValueOnce(syntheticWav());
  await expect(workOneVoxCloudJob()).resolves.toMatchObject({ state: "failed" });
  expect(mock.upload.mock.calls.map(([, , mime]) => mime)).toEqual(["audio/wav"]);
});

it("persists the provider cooldown for a scheduled retry without another submission", async () => {
  mock.generate.mockRejectedValue(new VoxCloudError("VoxCPM2 rate limit reached.", true, 90));
  await expect(workOneVoxCloudJob(["clip"], { versions: ["version"] })).resolves
    .toMatchObject({ state: "failed" });
  expect(mock.generate).toHaveBeenCalledTimes(1);
  expect(mock.rpc).toHaveBeenLastCalledWith("lesson_mp3_vox_cloud_step", expect.objectContaining({
    p_patch: expect.objectContaining({
      status: "failed", backoff: 90, error: expect.stringMatching(/^Automatic retry scheduled/),
    }),
  }));
});

it("does not synthesize a job claimed just as the background batch was paused", async () => {
  mock.control.mockResolvedValue({ data: { vox_cloud_settings: { fixedBackgroundBatch: null } } });
  await expect(workOneVoxCloudJob(["clip"], { versions: ["version"] })).resolves
    .toEqual({ state: "idle" });
  expect(mock.generate).not.toHaveBeenCalled();
  expect(mock.rpc).toHaveBeenLastCalledWith("lesson_mp3_vox_cloud_requeue", {
    p_version: "version", p_generate: true,
  });
});

it("lets an in-flight claim proceed when another device adds versions to its batch", async () => {
  mock.control.mockResolvedValue({ data: { vox_cloud_settings: {
    fixedBackgroundBatch: { versions: ["version", "added-from-phone"] },
  } } });
  mock.generate.mockResolvedValue(syntheticWav());
  await expect(workOneVoxCloudJob(["clip"], { versions: ["version"] })).resolves
    .toMatchObject({ state: "pending" });
  expect(mock.generate).toHaveBeenCalledTimes(1);
});

it("checkpoints long Cloud clips between requests and renders only the missing part next time", async () => {
  vi.useFakeTimers();
  let attempts = 1;
  const original = mock.rpc.getMockImplementation()!;
  mock.rpc.mockImplementation(async (name, args) => {
    const result = await original(name, args);
    return name === "lesson_mp3_vox_cloud_claim" ? [{ ...result[0], attempts }] : result;
  });
  const audio = new Map<string, Uint8Array>();
  mock.stored.mockImplementation(async (path) => audio.get(path));
  mock.upload.mockImplementation(async (path, bytes) => { audio.set(path, bytes); });
  mock.generate
    .mockRejectedValueOnce(new VoxCloudLengthError("too long"))
    .mockImplementationOnce(async () => {
      vi.setSystemTime(Date.now() + 91_000);
      return syntheticWav();
    })
    .mockResolvedValueOnce(syntheticWav());

  const background = { versions: ["version"] };
  await expect(workOneVoxCloudJob(["clip"], background)).resolves.toEqual({ state: "continuing" });
  expect(mock.generate).toHaveBeenCalledTimes(2);
  expect([...audio.keys()]).toEqual([expect.stringMatching(/part-0-0\.wav$/)]);
  expect(mock.rpc).toHaveBeenLastCalledWith("lesson_mp3_vox_cloud_requeue", {
    p_version: "version", p_generate: true,
  });

  attempts++;
  mock.splitRows.mockResolvedValue({ data: [{ detail: mock.event.mock.calls.find(([, kind]) => kind === "vox_cloud_split")?.[2] }] });
  await expect(workOneVoxCloudJob(["clip"], background)).resolves.toMatchObject({ state: "pending" });
  expect(mock.generate).toHaveBeenCalledTimes(3);
});
