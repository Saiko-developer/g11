import { beforeEach, expect, it, vi } from "vitest";
import { grade12Unit1Lessons as lessons } from "@/data/classroom/grade12-unit1";
import { audioCatalog } from "@/lib/permanent-audio/catalog.server";
import { syntheticWav } from "@/lib/permanent-audio/test-wav";
import { wavToMp3 } from "@/lib/permanent-audio/codec.server";
import { grade12ClassroomAudio, grade12Draft } from "./grade12-review.server";

const mocks = vi.hoisted(() => ({ rows: vi.fn(), stored: vi.fn(), version: vi.fn(), catalog: vi.fn() }));
vi.mock("@/lib/permanent-audio/store.server", () => ({
  audioDb: () => ({
    from(table: string) {
      const query = {
        select: () => query,
        eq: () => query,
        in: () => query,
        is: () => query,
        not: () => query,
        order: () => query,
        limit: () => query,
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve(mocks.rows(table)).then(resolve),
        maybeSingle: () =>
          table === "lesson_mp3_versions"
            ? mocks.version()
            : mocks.catalog(),
      };
      return query;
    },
  }),
  stored: mocks.stored,
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.rows.mockReturnValue({ data: [], error: null });
  mocks.catalog.mockResolvedValue({ data: { approved_version: "current-version" } });
});

it("keeps clip identities stable when one Teaching Setup draft changes", async () => {
  const initial = await grade12Draft(lessons.writing);
  expect(initial.valid).toBe(true);
  mocks.rows.mockReturnValue({
    data: [{ id: initial.clips[0].id, script_draft: "အခု စာပြန်ရေးကြမယ်။" }],
  });
  const saved = await grade12Draft(lessons.writing);
  expect(saved.clips.map((clip) => clip.id)).toEqual(initial.clips.map((clip) => clip.id));
  expect(saved.hash).not.toBe(initial.hash);
  expect(saved.narration[0]).toBe("အခု စာပြန်ရေးကြမယ်။");
  expect(saved.narration.slice(1)).toEqual(initial.narration.slice(1));
  mocks.rows.mockReturnValue({ data: [{ id: initial.clips[0].id, script_draft: "[text]" }] });
  expect((await grade12Draft(lessons.writing)).valid).toBe(false);
});

it("plays only the recording whose approved script matches the reviewed snapshot", async () => {
  const clip = (await audioCatalog()).find((item) => item.lesson_id === "g12-u1-writing")!;
  const version = {
    clip_id: clip.id,
    script_hash: clip.script_hash,
    status: "approved",
    storage_path: "audio.mp3",
    script_text: "အသစ် ပြင်ထားသော စာသား။",
  };
  mocks.version.mockResolvedValue({ data: version });
  const blocked = await grade12ClassroomAudio(lessons.writing, 0, clip.text);
  expect(blocked.status).toBe(409);
  expect(mocks.stored).not.toHaveBeenCalled();
  const bytes = wavToMp3(syntheticWav()).bytes;
  mocks.stored.mockResolvedValue(bytes);
  const audio = await grade12ClassroomAudio(lessons.writing, 0, version.script_text);
  expect(audio.headers.get("Content-Type")).toBe("audio/mpeg");
  expect(new Uint8Array(await audio.arrayBuffer())).toEqual(bytes);
});

it("reuses the current Grade 12 Grammar versions and ignores grammar drafts", async () => {
  const refs = lessons.grammar.existingAudio!;
  const clips = (await audioCatalog()).filter((clip) =>
    refs.some((ref) => ref.lessonId === clip.lesson_id && ref.index + 1 === clip.segment_order),
  );
  mocks.rows.mockImplementation((table: string) => ({
    data:
      table === "lesson_mp3_versions"
        ? clips.map((clip, index) => ({
            id: "approved-" + index,
            script_text: "Existing recording " + clip.lesson_id,
          }))
        : clips.map((clip, index) => ({
            id: clip.id,
            approved_version: "approved-" + index,
            script_draft: "Do not use",
          })),
  }));
  const draft = await grade12Draft(lessons.grammar);
  expect(draft.valid).toBe(true);
  expect(draft.narration).toEqual(refs.map(({ lessonId }) => "Existing recording " + lessonId));
});

it("keeps the published audio version available when a replacement takes the Audio Manager approval pointer", async () => {
  const clip = (await audioCatalog()).find((item) => item.lesson_id === "g12-u1-writing")!;
  mocks.version.mockResolvedValue({
    data: {
      clip_id: clip.id,
      script_hash: clip.script_hash,
      status: "approved",
      storage_path: "published.mp3",
      script_text: clip.text,
    },
  });
  mocks.stored.mockResolvedValue(wavToMp3(syntheticWav()).bytes);
  const audio = await grade12ClassroomAudio(
    lessons.writing,
    0,
    clip.text,
    false,
    "published-version",
  );
  expect(audio.status).toBe(200);
  expect(mocks.stored).toHaveBeenCalledWith("published.mp3");
});

it("skips a removed clip for prefetch and playback, including an already pinned version", async () => {
  mocks.catalog.mockResolvedValue({ data: { approved_version: "current-version", removed_from_lesson: true } });
  for (const verifyOnly of [false, true]) {
    const response = await grade12ClassroomAudio(lessons.writing, 0, "Reviewed narration.", verifyOnly, "pinned-version");
    expect(response.status).toBe(204);
  }
  expect(mocks.version).not.toHaveBeenCalled();
  expect(mocks.stored).not.toHaveBeenCalled();
});

it("uses the corrected Unit 3 Grammar recording from its approved catalog row", async () => {
  const { getUnitLesson } = await import("./unit-course");
  const { grade12GrammarApprovedRouting: routes } = await import("@/lib/permanent-audio/grade12-grammar-approved-routing");
  const lesson = getUnitLesson(12, 3, "grammar")!;
  const cursor = lesson.existingAudio!.findIndex(({ lessonId, index }) =>
    lessonId === "grade12-unit3-participle" && index === 0,
  );
  expect(cursor).toBeGreaterThanOrEqual(0);
  const route = routes["grade12-unit3-participle"];
  const source = (await audioCatalog()).find((clip) =>
    clip.lesson_id === route.lessonId && clip.segment_order === 1,
  )!;
  const script = "Approved explanation for the correct topic.";
  mocks.catalog.mockResolvedValue({ data: { approved_version: route.misplaced } });
  mocks.version.mockResolvedValue({
    data: { clip_id: source.id, script_hash: source.script_hash, status: "approved", storage_path: "corrected.mp3", script_text: script },
  });
  mocks.stored.mockResolvedValue(wavToMp3(syntheticWav()).bytes);
  const result = await grade12ClassroomAudio(lesson, cursor, script, false, route.recording);
  expect(result.status).toBe(200);
  expect(mocks.stored).toHaveBeenCalledWith("corrected.mp3");
});
