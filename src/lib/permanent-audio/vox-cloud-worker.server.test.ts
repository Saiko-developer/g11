import { createHash } from "node:crypto";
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
}));
vi.mock("./catalog.server", () => ({
  findAudioClip: async () => ({
    id: "clip",
    script_hash: "hash",
    text: "Compiled",
    grade: 10,
    unit: 1,
    section: "grammar",
  }),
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
const approved = syntheticWav(3);
const referenceId = createHash("sha256").update(approved).digest("hex");
const approvedPath = "voice-references/voxcpm2/" + referenceId;
const approvedSettings = { reference: referenceId, referenceEnabled: true };
const remoteReference = { path: "/tmp/gradio/reference.wav", meta: { _type: "gradio.FileData" } };
beforeEach(() => {
  vi.resetAllMocks();
  mock.event.mockResolvedValue(undefined);
  mock.stored.mockImplementation(async (path) => (path === approvedPath ? approved : null));
  mock.referenceUpload.mockResolvedValue(remoteReference);
  mock.splitRows.mockResolvedValue({ data: [] });
  mock.rpc.mockImplementation(async (name) =>
    name === "lesson_mp3_vox_cloud_claim"
      ? [
          {
            id: "job",
            clip_id: "clip",
            version_id: "version",
            token: "fence",
            allow_generation: true,
            vox_cloud_settings: approvedSettings,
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
  expect(mock.generate.mock.calls[0][0]).toContain(
    "သိမ်းထားသော စာသား။ Verb plus I N G, ကို ဖတ်ပါ။",
  );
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
            vox_cloud_settings: approvedSettings,
          },
        ]
      : true,
  );
  const cached = new Map<string, Uint8Array>();
  mock.stored.mockImplementation(async (path) =>
    path === approvedPath ? approved : cached.get(path),
  );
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

it("passes the same approved recording on every request for the clip", async () => {
  mock.generate
    .mockRejectedValueOnce(new VoxCloudLengthError("too long"))
    .mockResolvedValueOnce(syntheticWav(3))
    .mockResolvedValueOnce(syntheticWav(3));
  await expect(workOneVoxCloudJob()).resolves.toMatchObject({ state: "pending" });
  expect(mock.referenceUpload).toHaveBeenCalledTimes(1);
  expect(mock.referenceUpload).toHaveBeenCalledWith(approved, "wav", expect.any(AbortSignal));
  expect(mock.generate.mock.calls.map((call) => call[2])).toEqual(Array(3).fill(remoteReference));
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

it("reports a missing recording before making a generation request", async () => {
  mock.stored.mockResolvedValue(null);
  await expect(workOneVoxCloudJob()).resolves.toMatchObject({
    state: "failed",
    message: expect.stringMatching(/reference audio is missing/),
  });
  expect(mock.generate).not.toHaveBeenCalled();
  expect(mock.referenceUpload).not.toHaveBeenCalled();
});

it("reports a mismatched recording before uploading it", async () => {
  mock.stored.mockImplementation(async (path) => (path === approvedPath ? syntheticWav(2) : null));
  await expect(workOneVoxCloudJob()).resolves.toMatchObject({
    state: "failed",
    message: expect.stringMatching(/could not verify/),
  });
  expect(mock.generate).not.toHaveBeenCalled();
  expect(mock.referenceUpload).not.toHaveBeenCalled();
});
