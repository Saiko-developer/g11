import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { workOneVoxCloudJob } from "./vox-cloud-worker.server";
import { VoxCloudError } from "./vox-cloud-api.server";
import { syntheticWav } from "./test-wav";

const mock = vi.hoisted(() => ({
  rpc: vi.fn(),
  stored: vi.fn(),
  upload: vi.fn(),
  generate: vi.fn(),
}));
vi.mock("./catalog.server", () => ({
  audioCatalog: async () => [
    { id: "clip", script_hash: "hash", text: "Compiled", grade: 10, unit: 1, section: "grammar" },
  ],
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
  event: async () => undefined,
  audioDb: () => ({ storage: { from: () => ({ remove: async () => ({ error: null }) }) } }),
}));
vi.mock(import("./vox-cloud-api.server"), async (original) => ({
  ...(await original()),
  generateVoxCloudAudio: mock.generate,
}));
beforeEach(() => {
  vi.resetAllMocks();
  mock.rpc.mockImplementation(async (name) =>
    name === "lesson_mp3_vox_cloud_claim"
      ? [
          {
            id: "job",
            clip_id: "clip",
            version_id: "version",
            token: "fence",
            allow_generation: true,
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
  expect(mock.generate.mock.calls[0][0]).toContain("သိမ်းထားသော စာသား။ Verb plus I N G");
  expect(mock.upload.mock.calls.filter(([, , type]) => type === "audio/mpeg")).toHaveLength(1);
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
