import { beforeEach, expect, it, vi } from "vitest";
import {
  setVoxCloudBackgroundBatch,
  workVoxCloudBackgroundBatch,
} from "./vox-cloud-background.server";

const mock = vi.hoisted(() => ({
  control: vi.fn(),
  jobs: vi.fn(),
  save: vi.fn(),
  requeue: vi.fn(),
  work: vi.fn(),
}));

vi.mock("./store.server", () => {
  function list() {
    return { select: list, eq: list, in: mock.jobs };
  }
  return {
    rpc: mock.requeue,
    audioDb: () => ({
      from: (table: string) =>
        table === "lesson_mp3_jobs"
          ? list()
          : {
              select: () => ({ eq: () => ({ single: mock.control }) }),
              update: mock.save,
            },
    }),
  };
});
vi.mock("./vox-cloud-worker.server", () => ({
  workOneVoxCloudJob: mock.work,
  VOX_CLOUD_CONTINUATION_PREFIX: "Continuing from saved audio. ",
  VOX_CLOUD_RETRY_PREFIX: "Automatic retry scheduled. ",
  VOX_CLOUD_RECOVERY_PREFIX: "Automatic saved-audio check scheduled. ",
}));

const versions = ["ca95858c-627d-4485-8745-f31743d269e3", "6313205a-1e12-42df-b541-dfe56fe83c54"];
const current = (next: string | null = null) => ({
  vox_cloud_settings: { enabled: true, fixedBackgroundBatch: { versions } },
  vox_cloud_next: next,
});
const success = <T>(data: T) => ({ data, error: null });
const job = (index: number, state: string, last_error: string | null = null, attempts = 1) => ({
  version_id: versions[index],
  clip_id: "clip-" + index,
  state,
  attempts,
  lesson_mp3_versions: { status: state === "queued" ? "queued" : "failed", last_error },
});

beforeEach(() => {
  vi.resetAllMocks();
  mock.control.mockResolvedValue(success(current()));
  mock.work.mockResolvedValue({ state: "pending" });
  mock.requeue.mockResolvedValue(true);
  const update = {
    eq: () => update,
    select: () => ({ maybeSingle: async () => success({ id: 1 }) }),
  };
  mock.save.mockReturnValue(update);
});

it("uses the saved batch and keeps the next queued clip moving after a terminal failure", async () => {
  mock.jobs.mockResolvedValue(success([job(0, "failed", "Invalid reference"), job(1, "queued")]));
  await expect(workVoxCloudBackgroundBatch()).resolves.toEqual({ state: "pending" });
  expect(mock.jobs).toHaveBeenCalledWith("version_id", versions);
  expect(mock.work).toHaveBeenCalledWith(["clip-1"], { versions });
  expect(mock.requeue).not.toHaveBeenCalled();
});

it("waits for the persisted cooldown before retrying a definite rejection", async () => {
  mock.control.mockResolvedValueOnce(success(current(new Date(Date.now() + 60_000).toISOString())));
  await expect(workVoxCloudBackgroundBatch()).resolves.toEqual({ state: "cooling-down" });
  expect(mock.work).not.toHaveBeenCalled();
  mock.jobs.mockResolvedValue(
    success([
      job(0, "failed", "Automatic retry scheduled. VoxCPM2 rate limit reached."),
      job(1, "failed", "Automatic retry scheduled. VoxCPM2 rate limit reached.", 3),
    ]),
  );
  await workVoxCloudBackgroundBatch();
  expect(mock.requeue.mock.calls).toEqual([
    ["lesson_mp3_vox_cloud_requeue", { p_version: versions[0], p_generate: true }],
  ]);
  expect(mock.work).toHaveBeenCalledWith(["clip-0"], { versions });
});

it("recovers an expired claim without permission to resubmit missing audio", async () => {
  mock.jobs.mockResolvedValue(success([job(0, "interrupted"), job(1, "queued")]));
  await workVoxCloudBackgroundBatch();
  expect(mock.requeue).toHaveBeenCalledWith("lesson_mp3_vox_cloud_requeue", {
    p_version: versions[0],
    p_generate: false,
  });
  expect(mock.work).toHaveBeenCalledWith(["clip-0", "clip-1"], { versions });
});

it("persists the queued versions and pauses without discarding them", async () => {
  mock.control.mockResolvedValueOnce(success({ vox_cloud_settings: { enabled: true } }));
  mock.jobs.mockResolvedValue(success([{ version_id: versions[0] }]));
  await setVoxCloudBackgroundBatch(["clip-0"]);
  expect(mock.save).toHaveBeenCalledWith({
    vox_cloud_settings: { enabled: true, fixedBackgroundBatch: { versions: [versions[0]] } },
  });
  await setVoxCloudBackgroundBatch([]);
  expect(mock.save).toHaveBeenLastCalledWith({
    vox_cloud_settings: { enabled: true, fixedBackgroundBatch: null },
  });
  mock.control.mockResolvedValueOnce(success({ vox_cloud_settings: { enabled: true } }));
  await expect(workVoxCloudBackgroundBatch()).resolves.toEqual({ state: "idle" });
  expect(mock.work).not.toHaveBeenCalled();
});

it("merges a concurrent device update and keeps each version only once", async () => {
  const third = "28e02354-2dc5-4c5a-a5bc-4d37775a56a2";
  mock.control.mockResolvedValueOnce(
    success({
      vox_cloud_settings: { enabled: true, fixedBackgroundBatch: { versions: [versions[0]] } },
    }),
  );
  mock.jobs.mockResolvedValue(success([{ version_id: versions[0] }, { version_id: third }]));
  const lostUpdate = {
    eq: () => lostUpdate,
    select: () => ({ maybeSingle: async () => success(null) }),
  };
  mock.save.mockReturnValueOnce(lostUpdate);

  await expect(setVoxCloudBackgroundBatch(["clip-0", "clip-2"])).resolves.toEqual({ added: 1 });
  expect(mock.save).toHaveBeenCalledTimes(2);
  expect(mock.save).toHaveBeenLastCalledWith({
    vox_cloud_settings: { enabled: true, fixedBackgroundBatch: { versions: [...versions, third] } },
  });
});

it("processes a queued sibling when an interrupted clip cannot be requeued", async () => {
  mock.jobs.mockResolvedValue(success([job(0, "interrupted"), job(1, "queued")]));
  mock.requeue.mockRejectedValue(new Error("Temporary database error"));
  await expect(workVoxCloudBackgroundBatch()).resolves.toEqual({ state: "pending" });
  expect(mock.work).toHaveBeenCalledWith(["clip-1"], { versions });
  expect(mock.save).not.toHaveBeenCalled();
});

it("continues a checkpoint even after several successful worker passes", async () => {
  mock.jobs.mockResolvedValue(success([job(0, "failed", "Continuing from saved audio. Waiting for a worker.", 6)]));
  await workVoxCloudBackgroundBatch();
  expect(mock.requeue).toHaveBeenCalledWith("lesson_mp3_vox_cloud_requeue", {
    p_version: versions[0], p_generate: true,
  });
  expect(mock.work).toHaveBeenCalledWith(["clip-0"], { versions });
});
