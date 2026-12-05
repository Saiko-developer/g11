import { createHash } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import { grade12PublishedBoard, grade12SupportReview } from "./grade12-board.server";

const mock = vi.hoisted(() => ({
  catalog: vi.fn(),
  support: vi.fn(),
  admin: vi.fn(),
  write: vi.fn(),
  generate: vi.fn(),
}));
vi.mock("./teaching-script-generation.server", () => ({
  generateGrade12BoardSupport: mock.generate,
}));
vi.mock("./db.server", () => ({ classroomAdmin: mock.admin }));
vi.mock("@/lib/permanent-audio/catalog.server", () => ({
  audioCatalog: async () => [],
  supplementalClip: (row: { authored_script?: string }) =>
    row.authored_script ? [{ ...row, source: "supplemental" }] : [],
}));
vi.mock("@/lib/permanent-audio/store.server", () => ({
  audioDb: () => ({
    from: (table: string) => {
      const read = table === "lesson_mp3_catalog" ? mock.catalog : mock.support;
      const query = {
        select: () => query,
        eq: () => query,
        not: () => query,
        order: () => query,
        limit: () => query,
        then: (resolve: (value: unknown) => void) => Promise.resolve(read()).then(resolve),
        upsert: mock.write,
      };
      return query;
    },
  }),
  stored: vi.fn(),
}));

const id = "teaching-extra-test";
const script = "Exact saved oral text.";
const narrationHash = createHash("sha256").update(script).digest("hex");
const support = { title: "Teaching cue", notes: ["Short support"], focus: [], formulas: [] };
const row = {
  id,
  unit: 12,
  grade: 12,
  lesson_id: "g12-u12-speaking-supplemental",
  section: "speaking",
  segment_order: 1,
  authored_script: script,
  script_hash: "baseline",
  approved_version: "current-audio",
  approved: {
    id: "current-audio",
    clip_id: id,
    script_hash: "baseline",
    script_text: script,
    status: "approved",
    storage_path: "private/audio.mp3",
    bytes: 1000,
  },
};
beforeEach(() => {
  vi.resetAllMocks();
  mock.catalog.mockReturnValue({ data: [row] });
  mock.support.mockReturnValue({ data: [{ clip_id: id, narration_hash: narrationHash, support }] });
  mock.write.mockResolvedValue({ error: null });
  mock.admin.mockResolvedValue(true);
});

it("opens a later section only for approved audio and exactly matching reviewed support", async () => {
  const board = await grade12PublishedBoard(12, "speaking");
  expect(board?.lesson.id).toBe("g12-u12-speaking-board");
  expect(board?.narration).toEqual([script]);
  expect(board?.support).toEqual([support]);

  mock.catalog.mockReturnValue({
    data: [{ ...row, approved: { ...row.approved, audio_deleted_at: "deleted" } }],
  });
  await expect(grade12PublishedBoard(12, "speaking")).resolves.toBeNull();

  mock.catalog.mockReturnValue({ data: [row] });
  mock.support.mockReturnValue({ data: [{ clip_id: id, narration_hash: "stale", support }] });
  await expect(grade12PublishedBoard(12, "speaking")).resolves.toBeNull();

  mock.support.mockReturnValue({
    data: [
      { clip_id: id, narration_hash: narrationHash, support: { ...support, guidanceOnly: true } },
    ],
  });
  await expect(grade12PublishedBoard(12, "speaking")).resolves.toBeNull();
});

it("allows an admin to approve notes for a new script without rewriting narration or requiring audio", async () => {
  const draft = "A newer saved oral script.";
  const draftHash = createHash("sha256").update(draft).digest("hex");
  mock.catalog.mockReturnValue({ data: [{ ...row, script_draft: draft }] });
  const url = "https://test.invalid/api/teaching-script?mode=board-support&unit=12&skill=speaking";
  const submit = (hash: string) =>
    grade12SupportReview(
      new Request(url, {
        method: "POST",
        body: JSON.stringify({ clip: id, narrationHash: hash, support }),
      }),
      "teacher",
    );

  const listing = await grade12SupportReview(new Request(url), "teacher");
  const [entry] = (await listing.json()).clips;
  expect(entry).toMatchObject({ text: draft, narrationHash: draftHash, audioApproved: false });
  expect(entry).not.toHaveProperty("version");

  expect((await submit(narrationHash)).status).toBe(409);
  expect(mock.write).not.toHaveBeenCalled();
  expect((await submit(draftHash)).status).toBe(200);
  expect(mock.write).toHaveBeenCalledWith(
    expect.objectContaining({
      clip_id: id,
      narration_hash: draftHash,
      reviewed_by: "teacher",
      support,
    }),
    { onConflict: "clip_id,narration_hash" },
  );

  mock.admin.mockResolvedValue(false);
  expect((await submit(draftHash)).status).toBe(403);
});

it("generates an unapproved whiteboard draft from the current saved clip only", async () => {
  const saved = "Recently edited classroom narration.";
  mock.catalog.mockReturnValue({ data: [{ ...row, script_draft: saved }] });
  mock.generate.mockResolvedValue(support);
  const req = new Request(
    "https://test.invalid/api/teaching-script?mode=board-support&unit=12&skill=speaking",
    {
      method: "POST",
      body: JSON.stringify({ action: "generate", clip: id, narration: "Ignored client text" }),
    },
  );
  const response = await grade12SupportReview(req, "teacher");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    narrationHash: createHash("sha256").update(saved).digest("hex"),
    support,
  });
  expect(mock.generate).toHaveBeenCalledExactlyOnceWith(saved, "speaking", req.signal, 12);
  expect(mock.write).not.toHaveBeenCalled();
});
