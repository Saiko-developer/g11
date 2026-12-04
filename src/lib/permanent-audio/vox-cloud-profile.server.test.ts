import { afterEach, expect, it, vi } from "vitest";
import {
  saveVoxCloudProfile,
  voxCloudConfigured,
  voxCloudDailyRequestLimit,
  voxCloudEnabled,
  voxCloudProfile,
} from "./vox-cloud-profile.server";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  update: vi.fn(),
  written: vi.fn(),
  matchEnabled: vi.fn(),
  from: vi.fn(),
}));
vi.mock("./store.server", () => ({ audioDb: () => ({ from: mocks.from }) }));
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

it("uses the project switch, with explicit environment overrides and a disabled default", async () => {
  vi.stubEnv("AUDIO_VOXCPM2_CLOUD_ENABLED", undefined);
  expect(voxCloudConfigured({ enabled: true })).toBe(true);
  expect(voxCloudConfigured({ enabled: "true" })).toBe(false);
  expect(voxCloudConfigured({})).toBe(false);
  mocks.from.mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: mocks.read }) }) });
  mocks.read.mockResolvedValue({ data: { vox_cloud_settings: { enabled: true } }, error: null });
  expect(await voxCloudEnabled()).toBe(true);
  vi.stubEnv("AUDIO_VOXCPM2_CLOUD_ENABLED", "false");
  expect(await voxCloudEnabled()).toBe(false);
  vi.stubEnv("AUDIO_VOXCPM2_CLOUD_ENABLED", "true");
  expect(voxCloudConfigured({ enabled: false })).toBe(true);
  mocks.read.mockResolvedValue({ data: null, error: { code: "42703" } });
  expect(await voxCloudEnabled()).toBe(false);
});

it("preserves the stored switch when an admin saves voice settings", async () => {
  vi.stubEnv("AUDIO_VOXCPM2_CLOUD_ENABLED", undefined);
  mocks.read.mockResolvedValue({ data: { vox_cloud_settings: { enabled: true } }, error: null });
  mocks.written.mockResolvedValue({ data: { id: 1 }, error: null });
  mocks.matchEnabled.mockReturnValue({ select: () => ({ maybeSingle: mocks.written }) });
  mocks.update.mockReturnValue({ eq: () => ({ eq: mocks.matchEnabled }) });
  mocks.from.mockReturnValue({
    select: () => ({ eq: () => ({ maybeSingle: mocks.read }) }),
    update: mocks.update,
  });
  const next = voxCloudProfile({ instruction: "Teacher", speed: 1.1 });
  await saveVoxCloudProfile(next);
  expect(mocks.update).toHaveBeenCalledWith({ vox_cloud_settings: { ...next, enabled: true } });
  expect(mocks.matchEnabled).toHaveBeenCalledWith(
    "vox_cloud_settings",
    JSON.stringify({ enabled: true }),
  );
});

it("lets the project suspend or restore the daily cap without bypassing request tracking", async () => {
  vi.stubEnv("AUDIO_VOXCPM2_CLOUD_DAILY_REQUESTS", "12");
  mocks.from.mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: mocks.read }) }) });
  mocks.read
    .mockResolvedValueOnce({ data: { vox_cloud_settings: { dailyRequestLimit: 0 } } })
    .mockResolvedValueOnce({ data: { vox_cloud_settings: { dailyRequestLimit: 18 } } })
    .mockResolvedValueOnce({ data: { vox_cloud_settings: {} } })
    .mockResolvedValueOnce({
      data: { vox_cloud_settings: { dailyRequestLimit: 50, unlimitedTesting: true } },
    });
  await expect(voxCloudDailyRequestLimit()).resolves.toBeNull();
  await expect(voxCloudDailyRequestLimit()).resolves.toBe(18);
  await expect(voxCloudDailyRequestLimit()).resolves.toBe(12);
  await expect(voxCloudDailyRequestLimit()).resolves.toBeNull();
});
