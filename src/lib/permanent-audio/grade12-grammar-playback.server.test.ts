import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { grade12GrammarApprovedRouting as routing } from "./grade12-grammar-approved-routing";
import { readGrammarSupport, readVerifiedGrammarHeader } from "@/lib/grammarSpeechNote";
import { grade12GrammarPlayback } from "./grade12-grammar-playback.server";
import { wavToMp3 } from "./codec.server";
import { syntheticWav } from "./test-wav";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  version: vi.fn(),
  stored: vi.fn(),
  rpc: vi.fn(),
  upload: vi.fn(),
  vox: vi.fn(),
  gemini: vi.fn(),
  credit: vi.fn(),
}));
const lessonId = "grade12-unit12-relatives";
const approvedScript =
  "အတည်ပြုထားတဲ့ ရှင်းလင်းချက်ပါ။ Edit ထားတဲ့ ဥပမာပါ။ You must call your mother tonight.";
vi.mock("./catalog.server", () => ({
  audioCatalog: async () => [
    {
      source: "grade12-grammar",
      lesson_id: lessonId,
      segment_order: 1,
      id: "canonical-id",
      script_hash: "canonical-hash",
      text: "မူရင်း ရှင်းလင်းချက်ပါ။",
    },
    ...Object.keys(routing).map((lesson_id) => ({
      source: "grade12-grammar",
      lesson_id,
      segment_order: 1,
      id: lesson_id + "-clip",
      script_hash: lesson_id + "-hash",
      text: "Original script.",
    })),
  ],
}));
vi.mock("./store.server", () => ({
  audioDb: () => ({
    from: (table: string) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: () => mocks.read(table),
        update: () => chain,
      };
      return chain;
    },
  }),
  version: mocks.version,
  stored: mocks.stored,
  rpc: mocks.rpc,
  upload: mocks.upload,
}));
vi.mock("./vox-cloud-api.server", async (original) => ({
  ...(await original<typeof import("./vox-cloud-api.server")>()),
  generateVoxCloudAudio: mocks.vox,
}));
vi.mock("@/lib/ttsGenerate.server", () => ({ generateSpeech: mocks.gemini }));
vi.mock("@/lib/ai-credit.server", () => ({ withAiCredit: mocks.credit }));

const request = () =>
  grade12GrammarPlayback(
    new Request("https://test.example/api/tts", { method: "POST" }),
    "student",
    { lessonId, index: 0 },
  );
const version = {
  status: "approved",
  clip_id: "canonical-id",
  script_hash: "canonical-hash",
  storage_path: "approved.mp3",
  script_text: approvedScript,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("AUDIO_VOXCPM2_CLOUD_ENABLED", "");
  mocks.read.mockImplementation(async (table) => ({
    data:
      table === "lesson_mp3_catalog"
        ? { approved_version: "version-id", script_draft: "private draft" }
        : { vox_cloud_settings: { enabled: true, unlimitedTesting: true } },
  }));
  mocks.version.mockResolvedValue(version);
  mocks.stored.mockResolvedValue(null);
  mocks.rpc.mockImplementation(async (method) =>
    method === "tutor_vox_claim" ? { state: "claimed", token: "lease" } : true,
  );
  mocks.upload.mockResolvedValue(undefined);
  mocks.credit.mockImplementation((_request, _type, run) => run());
  mocks.gemini.mockResolvedValue(
    new Response("voice", { headers: { "Content-Type": "audio/wav" } }),
  );
});
afterEach(() => vi.unstubAllEnvs());

it("serves the exact approved MP3 and the edited version's note before contacting either provider", async () => {
  const bytes = wavToMp3(syntheticWav()).bytes;
  mocks.stored.mockResolvedValueOnce(bytes);
  const audio = await request();
  expect(audio.status).toBe(200);
  expect(audio.headers.get("X-Lesson-Audio")).toBe("approved-mp3");
  expect(readGrammarSupport(audio.headers.get("X-Lesson-Support"))).toEqual([
    expect.objectContaining({ sentence: "You must call your mother tonight." }),
  ]);
  expect(audio.headers.get("X-Lesson-Note")).toBeNull();
  expect(new Uint8Array(await audio.arrayBuffer())).toEqual(bytes);
  expect(mocks.version).toHaveBeenCalledWith("version-id");
  expect(mocks.stored).toHaveBeenCalledWith("approved.mp3");
  expect(mocks.vox).not.toHaveBeenCalled();
  expect(mocks.credit).not.toHaveBeenCalled();
});

it.each(["matching", "stale version", "unspoken example"])(
  "serves approved audio with a %s cue sheet",
  async (status) => {
    const bytes = wavToMp3(syntheticWav()).bytes;
    const duration = 90;
    const cues = [
      { atSeconds: 0, title: "Usage", rule: "Use must to express obligation." },
      {
        atSeconds: 60,
        title: "Example",
        rule: "Must is followed by the base verb.",
        sentence: status === "unspoken example" ? "He must walk home." : "You must call your mother tonight.",
      },
    ];
    const document = {
      duration,
      cues,
      versionId: status === "stale version" ? "other-version" : "version-id",
    };
    mocks.version.mockResolvedValue({ ...version, id: "version-id", duration });
    mocks.stored.mockResolvedValueOnce(bytes)
      .mockResolvedValueOnce(new TextEncoder().encode(JSON.stringify(document)));
    const audio = await request();
    expect(readVerifiedGrammarHeader(audio.headers.get("X-Lesson-Timeline")))
      .toEqual(status === "matching" ? cues : []);
    expect(new Uint8Array(await audio.arrayBuffer())).toEqual(bytes);
    expect(mocks.stored).toHaveBeenCalledWith("approved.mp3.notes.json");
    expect(mocks.upload).not.toHaveBeenCalled();
  },
);

it("uses VoxCPM2 with the approved script when its recording is missing", async () => {
  mocks.vox.mockResolvedValue(syntheticWav());
  const audio = await request();
  expect(audio.headers.get("X-Lesson-Audio")).toBe("voxcpm2-cloud");
  expect(readGrammarSupport(audio.headers.get("X-Lesson-Support"))).toEqual([
    expect.objectContaining({ sentence: "You must call your mother tonight." }),
  ]);
  expect(audio.headers.get("X-Lesson-Note")).toBeNull();
  expect(mocks.vox).toHaveBeenCalledWith(
    approvedScript,
    expect.any(String),
    null,
    expect.any(AbortSignal),
  );
  expect(mocks.credit).not.toHaveBeenCalled();
});

it("uses Gemini through existing credits only after VoxCPM2 fails", async () => {
  mocks.vox.mockRejectedValue(Error("provider unavailable"));
  const audio = await request();
  expect(audio.headers.get("X-Lesson-Audio")).toBe("gemini");
  expect(mocks.vox.mock.invocationCallOrder[0]).toBeLessThan(
    mocks.gemini.mock.invocationCallOrder[0],
  );
  expect(mocks.gemini).toHaveBeenCalledWith(
    expect.objectContaining({ text: approvedScript, provider: "gemini" }),
  );
  expect(mocks.credit).toHaveBeenCalledOnce();
});

it("never reads a nonapproved version or exposes an unpublished script", async () => {
  mocks.version.mockResolvedValue({ ...version, status: "pending" });
  mocks.vox.mockRejectedValue(Error("provider unavailable"));
  const audio = await request();
  expect(readGrammarSupport(audio.headers.get("X-Lesson-Support"))).toEqual([]);
  expect(mocks.stored).not.toHaveBeenCalledWith("approved.mp3");
  expect(mocks.gemini).toHaveBeenCalledWith(
    expect.objectContaining({ text: "မူရင်း ရှင်းလင်းချက်ပါ။" }),
  );
});

it("honors removal without generating replacement audio", async () => {
  mocks.read.mockResolvedValue({
    data: { approved_version: "version-id", removed_from_lesson: true },
  });
  expect((await request()).status).toBe(204);
  expect(mocks.stored).not.toHaveBeenCalled();
  expect(mocks.vox).not.toHaveBeenCalled();
  expect(mocks.gemini).not.toHaveBeenCalled();
});

it("does not spend TTS credits when approval lookup fails", async () => {
  mocks.read.mockResolvedValue({ error: { code: "unavailable" } });
  expect((await request()).status).toBe(503);
  expect(mocks.gemini).not.toHaveBeenCalled();
});

it.each([
  ["grade12-unit3-participle", "grade12-unit3-emphasis", "Participle Phrases"],
  ["grade12-unit3-emphasis", "grade12-unit3-parallel", "It is or It was"],
  ["grade12-unit3-parallel", "grade12-unit3-participle", "Not only but also"],
  ["grade12-unit7-cause-verbs", "grade12-unit7-cause-links", "Verbs of Cause and Effect"],
  ["grade12-unit7-cause-links", "grade12-unit7-cause-verbs", "Linking Words for Cause and Effect"],
] as const)("reuses the matched recording for %s", async (lessonId, source, topic) => {
  mocks.read.mockResolvedValue({ data: { approved_version: routing[lessonId].misplaced } });
  mocks.version.mockResolvedValue({
    ...version,
    clip_id: source + "-clip",
    script_hash: source + "-hash",
    script_text: `${topic}။ You should review this example.`,
  });
  mocks.stored.mockResolvedValue(wavToMp3(syntheticWav()).bytes);
  const response = await grade12GrammarPlayback(
    new Request("https://test.example/api/tts"),
    "student",
    { lessonId, index: 0 },
  );
  expect(response.status).toBe(200);
  expect(mocks.version).toHaveBeenCalledWith(routing[source].misplaced);
  expect(readGrammarSupport(response.headers.get("X-Lesson-Support"))[0]?.sentence).toBe(
    "You should review this example.",
  );
  expect(mocks.vox).not.toHaveBeenCalled();
  expect(mocks.gemini).not.toHaveBeenCalled();
});

it("does not regenerate or play the misplaced clip when a corrected recording is unavailable", async () => {
  const lessonId = "grade12-unit3-participle";
  mocks.read.mockResolvedValue({ data: { approved_version: routing[lessonId].misplaced } });
  mocks.version.mockResolvedValue(null);
  expect(
    (
      await grade12GrammarPlayback(new Request("https://test.example/api/tts"), "student", {
        lessonId,
        index: 0,
      })
    ).status,
  ).toBe(503);
  expect(mocks.stored).not.toHaveBeenCalled();
  expect(mocks.vox).not.toHaveBeenCalled();
  expect(mocks.gemini).not.toHaveBeenCalled();
});

it("lets a subsequent approval on the correct lesson take priority", async () => {
  const lessonId = "grade12-unit7-cause-verbs";
  mocks.read.mockResolvedValue({ data: { approved_version: "new-approval" } });
  mocks.version.mockResolvedValue({
    ...version,
    clip_id: lessonId + "-clip",
    script_hash: lessonId + "-hash",
    script_text: "The severe storm caused great damage. It was a serious event.",
  });
  mocks.stored.mockResolvedValue(wavToMp3(syntheticWav()).bytes);
  const response = await grade12GrammarPlayback(
    new Request("https://test.example/api/tts"),
    "student",
    { lessonId, index: 0 },
  );
  expect(response.status).toBe(200);
  expect(mocks.version).toHaveBeenCalledExactlyOnceWith("new-approval");
  expect(readGrammarSupport(response.headers.get("X-Lesson-Support"))[0]?.sentence).toBe(
    "It was a serious event.",
  );
});
