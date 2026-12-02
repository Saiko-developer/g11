import { beforeEach, expect, it, vi } from "vitest";
import { importLessonMp3 } from "./import.server";
import { wavToMp3 } from "./codec.server";
import { syntheticWav } from "./test-wav";

const clipId = "g10-clip";
const userId = "00000000-0000-4000-8000-000000000001";
const narration = "ကဲ၊ Subject and Predicate ကို လေ့လာကြမယ်။";
const url = "https://academy.test/api/audio-manager?mp3=import&clip=g10-clip";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  version: vi.fn(),
}));

vi.mock("./catalog.server", () => ({
  usesTeachingScriptReview: () => false,
  audioCatalog: async () => [
    {
      id: "g10-clip",
      grade: 10,
      unit: 2,
      section: "grammar",
      script_hash: "test-hash",
      text: "Compiled text",
    },
  ],
}));
vi.mock("./store.server", () => ({
  audioDb: () => ({ rpc: mocks.rpc, storage: { from: () => ({ remove: mocks.remove }) } }),
  upload: mocks.upload,
  version: mocks.version,
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.rpc.mockResolvedValue({ data: { state: "ready", script: narration } });
});

async function reviewedPost(body: ArrayBuffer, confirmed = true) {
  const snapshot = await importLessonMp3(new Request(url), clipId, userId);
  const { script, fingerprint } = await snapshot.json();
  expect(script).toBe(narration);
  return importLessonMp3(
    new Request(url, {
      method: "POST",
      headers: {
        "Content-Type": "audio/mpeg",
        "X-Audio-Script-Reviewed": confirmed ? fingerprint : "previous-script",
      },
      body,
    }),
    clipId,
    userId,
  );
}

it("stores a valid MP3 with the exact saved narration and no generation call", async () => {
  mocks.rpc
    .mockResolvedValueOnce({ data: { state: "ready", script: narration } })
    .mockResolvedValueOnce({ data: { state: "ready", script: narration } })
    .mockResolvedValueOnce({ data: { state: "pending" } });
  const encoded = wavToMp3(syntheticWav()).bytes;
  const mp3 = new Uint8Array(encoded.length + 128);
  mp3.set(encoded);
  mp3.set([84, 65, 71], encoded.length); // ID3v1 metadata from an external encoder
  const response = await reviewedPost(mp3.slice().buffer);
  expect(response.status).toBe(201);
  const { versionId } = await response.json();
  expect(mocks.upload).toHaveBeenCalledWith(
    `grade-10/unit-02/grammar/${versionId}/audio.mp3`,
    mp3,
    "audio/mpeg",
  );
  expect(mocks.rpc).toHaveBeenLastCalledWith(
    "lesson_mp3_import",
    expect.objectContaining({
      p_clip: clipId,
      p_hash: "test-hash",
      p_reviewed_script: narration,
      p_version: versionId,
      p_bytes: mp3.length,
    }),
  );
  expect(mocks.rpc.mock.calls.every(([name]) => name === "lesson_mp3_import")).toBe(true);
});

it("rejects mislabeled media and a stale script review before uploading", async () => {
  expect((await reviewedPost(syntheticWav().slice().buffer)).status).toBe(400);
  expect((await reviewedPost(syntheticWav().slice().buffer, false)).status).toBe(409);
  expect(mocks.upload).not.toHaveBeenCalled();
});

it("removes the unused object if the script changes while the recording is uploading", async () => {
  mocks.rpc
    .mockResolvedValueOnce({ data: { state: "ready", script: narration } })
    .mockResolvedValueOnce({ data: { state: "ready", script: narration } })
    .mockResolvedValueOnce({ data: { state: "changed" } });
  const response = await reviewedPost(wavToMp3(syntheticWav()).bytes.slice().buffer);
  expect(response.status).toBe(409);
  expect(mocks.remove).toHaveBeenCalledWith([mocks.upload.mock.calls[0][0]]);
});
