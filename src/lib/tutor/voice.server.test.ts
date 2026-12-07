import { beforeEach, expect, it, vi } from "vitest";
import { VoxCloudError } from "@/lib/permanent-audio/vox-cloud-api.server";
import { issueTutorVoiceTicket, tutorVoiceRequest } from "./voice.server";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  stored: vi.fn(),
  upload: vi.fn(),
  load: vi.fn(),
  insert: vi.fn(),
  generate: vi.fn(),
  reference: vi.fn(),
  speed: vi.fn(),
  voiceAnchor: vi.fn(),
  voicedSeconds: vi.fn(),
}));
vi.mock("@/lib/permanent-audio/store.server", () => ({
  rpc: mocks.rpc,
  upload: mocks.upload,
  stored: mocks.stored,
  audioDb: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ single: mocks.load }) }),
      insert: mocks.insert,
    }),
  }),
}));
vi.mock("@/lib/permanent-audio/vox-cloud-api.server", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  generateVoxCloudAudio: mocks.generate,
  uploadVoxReference: mocks.reference,
}));
// The pinned master-voice reference lives in storage; tests exercise the no-reference path.
vi.mock("@/lib/permanent-audio/vox-cloud-profile.server", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  readVoxReference: async () => null,
}));
vi.mock("@/lib/permanent-audio/vox-cloud-audio.server", () => ({
  decodeVoxAudio: () => ({ rate: 24000, pcm: new Int16Array([1, 2, 3]) }),
  pitchPreservingSpeed: mocks.speed,
  voxVoiceAnchor: mocks.voiceAnchor,
  voxVoicedSeconds: mocks.voicedSeconds,
  encodeVoxAudio: () => new Uint8Array([1, 2, 3]),
}));

const owner = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const speak = "<voice_only>ဒီနေ့ V3 ကို လေ့လာကြမယ်။</voice_only><board>Formula</board>";
async function testTicket(owner: string, raw: string, recovered?: string) {
  const result = await issueTutorVoiceTicket(owner, raw, recovered);
  if (!("ticket" in result)) throw Error(`Expected a voice ticket: ${result.reason}`);
  return result.ticket;
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("TUTOR_VOX_SIGNING_KEY", "test signing key at least 32 characters");
  mocks.load.mockResolvedValue({
    data: { vox_cloud_settings: { enabled: true, tutorEnabled: true, unlimitedTesting: true } },
  });
  mocks.stored.mockResolvedValue(null);
  mocks.speed.mockImplementation((pcm: Int16Array) => pcm);
});

it("issues voice tickets only for enabled Tutor, rejects edits or another account", async () => {
  const ticket = await testTicket(owner, speak);
  const token = ticket!.chunks[0].token;
  expect((await tutorVoiceRequest(other, token)).status).toBe(403);
  expect((await tutorVoiceRequest(owner, "x" + token)).status).toBe(403);
  expect(mocks.generate).not.toHaveBeenCalled();
  mocks.load.mockResolvedValue({
    data: { vox_cloud_settings: { enabled: true, tutorEnabled: false } },
  });
  await expect(issueTutorVoiceTicket(owner, speak)).resolves.toEqual({ reason: "unconfigured" });
});

it("records each submission while unlimited, caches an MP3 privately and never resubmits replay", async () => {
  const ticket = await testTicket(owner, speak);
  mocks.rpc.mockImplementation(async (name) =>
    name === "tutor_vox_claim" ? { state: "claimed", token: "lease" } : true,
  );
  mocks.generate.mockResolvedValue(new Uint8Array([1]));
  const token = ticket!.chunks[0].token;
  expect((await tutorVoiceRequest(owner, token)).headers.get("content-type")).toBe("audio/mpeg");
  expect(mocks.rpc).toHaveBeenCalledWith(
    "tutor_vox_reserve",
    expect.objectContaining({ p_daily: null, p_user_daily: null, p_retry: false }),
  );
  expect(mocks.generate).toHaveBeenCalledWith(
    "ဒီနေ့ Verb Form Three ကို လေ့လာကြမယ်။",
    expect.any(String),
    null,
    expect.any(AbortSignal),
  );
  expect(mocks.upload.mock.calls[0][0]).toMatch(new RegExp(`^tutor/${owner}/`));
  mocks.stored.mockResolvedValue(new Uint8Array([1, 2, 3]));
  expect((await tutorVoiceRequest(owner, token)).status).toBe(200);
  expect(mocks.generate).toHaveBeenCalledOnce();
});

it("does not retry an ambiguous provider failure and shows 202 for an active duplicate", async () => {
  const ticket = await testTicket(owner, speak);
  mocks.rpc.mockImplementation(async (name) =>
    name === "tutor_vox_claim" ? { state: "claimed", token: "lease" } : true,
  );
  mocks.generate.mockRejectedValue(new Error("Ambiguous timeout"));
  const token = ticket!.chunks[0].token;
  expect((await tutorVoiceRequest(owner, token)).status).toBe(503);
  expect(mocks.generate).toHaveBeenCalledOnce();
  expect(mocks.rpc).toHaveBeenCalledWith(
    "tutor_vox_finish",
    expect.objectContaining({ p_success: false }),
  );
  mocks.rpc.mockResolvedValue({ state: "running" });
  expect((await tutorVoiceRequest(owner, token)).status).toBe(202);
  expect(mocks.generate).toHaveBeenCalledOnce();
});

it.each([
  ["VoxCPM2 rate limit reached.", "rate_limit"],
  ["VoxCPM2 backend is busy.", "backend_busy"],
])("records known provider rejection and allows a later safe replay: %s", async (message, kind) => {
  const ticket = await testTicket(owner, speak);
  mocks.rpc.mockImplementation(async (name) =>
    name === "tutor_vox_claim" ? { state: "claimed", token: "lease" } : true,
  );
  mocks.generate.mockRejectedValue(new VoxCloudError(message, true, 45));
  const response = await tutorVoiceRequest(owner, ticket!.chunks[0].token);
  expect(response.status).toBe(429);
  expect(response.headers.get("Retry-After")).toBe("45");
  expect(await response.json()).toEqual({ state: "retryable" });
  expect(mocks.generate).toHaveBeenCalledOnce();
  expect(mocks.rpc).toHaveBeenCalledWith(
    "tutor_vox_finish",
    expect.objectContaining({
      p_success: false,
      p_backoff: 45,
      p_safe_retry: true,
    }),
  );
  expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ kind }));
});

it("anchors subsequent clips to the first clip's voice and pitch-preserving rate adjustment", async () => {
  const lesson = [
    "<voice_only>I get up early every morning. The bus leaves at seven thirty.</voice_only>",
    "<ui_display>Short note with I get up early every morning.</ui_display>",
    "<voice_only>He gets up early every morning. The train leaves at eight fifteen.</voice_only>",
  ].join("");
  const ticket = await testTicket(owner, lesson);
  expect(ticket?.chunks).toHaveLength(2);
  expect(ticket?.chunks[0].examples).toContain("I get up early every morning.");
  const cache = new Map<string, Uint8Array>();
  mocks.stored.mockImplementation(async (path) => cache.get(path) ?? null);
  mocks.upload.mockImplementation(async (path, bytes) => {
    cache.set(path, bytes);
  });
  mocks.rpc.mockImplementation(async (name) =>
    name === "tutor_vox_claim" ? { state: "claimed", token: "lease" } : true,
  );
  mocks.generate.mockResolvedValue(new Uint8Array([1]));
  const anchor = new Uint8Array([9]);
  mocks.voiceAnchor.mockReturnValue(anchor);
  mocks.reference.mockResolvedValue({ path: "mock/reference.wav" });
  mocks.voicedSeconds.mockReturnValueOnce(5).mockReturnValueOnce(3);

  expect((await tutorVoiceRequest(owner, ticket!.chunks[0].token)).status).toBe(200);
  expect((await tutorVoiceRequest(owner, ticket!.chunks[1].token)).status).toBe(200);
  expect(mocks.reference).toHaveBeenCalledTimes(1);
  expect(mocks.reference).toHaveBeenCalledWith(anchor, "wav", expect.any(AbortSignal));
  expect(mocks.generate.mock.calls[1][2]).toEqual({ path: "mock/reference.wav" });
  expect(mocks.speed.mock.calls.map((call) => call[2])).toEqual([1, 0.85]);
  expect((await tutorVoiceRequest(owner, ticket!.chunks[1].token)).status).toBe(200);
  expect(mocks.generate).toHaveBeenCalledTimes(2);
});

it("distinguishes missing setup, pilot restrictions, and text-only replies before making provider requests", async () => {
  vi.stubEnv("TUTOR_VOX_ALLOWED_USER_IDS", other);
  await expect(issueTutorVoiceTicket(owner, speak)).resolves.toEqual({ reason: "restricted" });
  vi.stubEnv("TUTOR_VOX_ALLOWED_USER_IDS", "");
  await expect(issueTutorVoiceTicket(owner, "My name is Alice Example.")).resolves.toEqual({
    reason: "textOnly",
  });
  vi.stubEnv("TUTOR_VOX_SIGNING_KEY", "");
  await expect(issueTutorVoiceTicket(owner, speak)).resolves.toEqual({ reason: "unconfigured" });
  expect(mocks.generate).not.toHaveBeenCalled();
});

it.each([
  "**Present Simple**\n\n- I get up early every morning.",
  "<board>**Present Simple**\n\n- I get up early every morning.</board>",
  "<voice_only>[...]</voice_only><board>**Present Simple**\n- I get up early every morning.</board>",
])(
  "sends only a separate spoken explanation to VoxCPM2 when the reply is screen-only: %s",
  async (answer) => {
    const oral = "ဒါက နေ့တိုင်း လုပ်လေ့ရှိတာကို ပြောတဲ့အတွက် Present Simple သုံးတာပါ။";
    await expect(issueTutorVoiceTicket(owner, answer)).resolves.toEqual({ reason: "textOnly" });
    await expect(
      issueTutorVoiceTicket(
        owner,
        answer,
        "<voice_only>I get up early every morning.</voice_only>",
      ),
    ).resolves.toEqual({ reason: "textOnly" });
    expect(mocks.generate).not.toHaveBeenCalled();
    const ticket = await testTicket(owner, answer, `<voice_only>${oral}</voice_only>`);
    expect(ticket.teacherNarration).toBe(true);
    expect(ticket.chunks).toHaveLength(1);
    mocks.rpc.mockImplementation(async (name) =>
      name === "tutor_vox_claim" ? { state: "claimed", token: "lease" } : true,
    );
    mocks.generate.mockResolvedValue(new Uint8Array([1]));
    const response = await tutorVoiceRequest(owner, ticket.chunks[0].token);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("audio/mpeg");
    expect(mocks.generate.mock.calls[0][0]).toBe(oral);
    expect(mocks.generate).toHaveBeenCalledOnce();
  },
);


it("keeps signed first clip identical when the streamed spoken prefix becomes a full answer", async () => {
  const identity = { id: "10000000-0000-4000-8000-000000000003", exp: Date.now() + 60000 };
  const first = "<voice_only>ဒီနေ့ သဒ္ဒါကို လေ့လာမယ်။</voice_only>";
  const final = first + "<voice_only>နောက်ထပ် ဥပမာကို ကြည့်ကြမယ်။</voice_only><board>Grammar rule</board>";
  const early = await issueTutorVoiceTicket(owner, first, undefined, identity);
  const complete = await issueTutorVoiceTicket(owner, final, undefined, identity);
  if (!("ticket" in early) || !("ticket" in complete)) throw Error("Expected tickets");
  expect(early.ticket.chunks[0].token).toBe(complete.ticket.chunks[0].token);
  expect(complete.ticket.chunks).toHaveLength(2);
});
