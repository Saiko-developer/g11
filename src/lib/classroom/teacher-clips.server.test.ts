import { beforeEach, expect, it, vi } from "vitest";
import { grade12TeacherClips } from "./teacher-clips.server";

const mocks = vi.hoisted(() => ({ rows: vi.fn(), filters: vi.fn(), stored: vi.fn() }));
vi.mock("@/lib/permanent-audio/store.server", () => ({
  stored: mocks.stored,
  audioDb: () => ({
    from: () => {
      const query = {
        select: () => query,
        eq: (field: string, value: unknown) => {
          mocks.filters(field, value);
          return query;
        },
        not: () => query,
        order: () => query,
        then: (resolve: (result: unknown) => unknown) =>
          Promise.resolve(mocks.rows()).then(resolve),
      };
      return query;
    },
  }),
}));

const request = (params: Record<string, string> = {}) =>
  grade12TeacherClips(
    new URLSearchParams({ grade: "12", unit: "12", skill: "reading", ...params }),
  );

const entry = (order: number) => {
  const id = `teaching-extra-${order}`;
  const version = `00000000-0000-4000-8000-00000000000${order}`;
  return {
    id,
    grade: 12,
    unit: 12,
    section: "reading",
    lesson_id: "g12-u12-reading-supplemental",
    segment_id: id,
    segment_order: order,
    script_hash: id,
    script_version: "supplemental-v1",
    authored_script: "Original",
    script_draft: "Unapproved draft",
    approved_version: version,
    removed_from_lesson: false,
    approved: {
      id: version,
      clip_id: id,
      script_hash: id,
      status: "approved",
      audio_deleted_at: null,
      storage_path: "private.mp3",
      script_text: `Approved teacher script ${order}`,
    },
  };
};

beforeEach(() => vi.resetAllMocks());

it("lists only approved teacher-authored narration in its saved order", async () => {
  const second = entry(2);
  const removed = { ...entry(3), removed_from_lesson: true };
  const pending = entry(4);
  pending.approved.status = "pending";
  const mismatched = entry(5);
  mismatched.approved.clip_id = "different-clip";
  const sixth = entry(6);
  const missingAudio = { ...sixth, approved: { ...sixth.approved, audio_deleted_at: "2026-12-03" } };
  mocks.rows.mockReturnValue({
    data: [{ ...second, approved: [second.approved] }, removed, pending, mismatched, missingAudio, entry(1)],
  });
  const result = await request();
  expect(await result.json()).toEqual({
    clips: [1, 2].map((order) => ({
      id: entry(order).id,
      version: entry(order).approved_version,
      text: `Approved teacher script ${order}`,
    })),
  });
  expect(mocks.filters).toHaveBeenCalledWith("unit", 12);
  expect(mocks.filters).toHaveBeenCalledWith("lesson_id", "g12-u12-reading-supplemental");
  expect(mocks.stored).not.toHaveBeenCalled();
});

it("serves the approved version only while that exact recording is available", async () => {
  const clip = entry(1);
  mocks.rows.mockReturnValue({ data: [clip] });
  mocks.stored.mockResolvedValue(new Uint8Array([1, 2, 3]));
  expect((await request({ clip: clip.id, version: entry(2).approved_version })).status).toBe(404);
  expect(mocks.stored).not.toHaveBeenCalled();
  const result = await request({ clip: clip.id, version: clip.approved_version });
  expect(result.headers.get("Content-Type")).toBe("audio/mpeg");
  expect(new Uint8Array(await result.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  expect(mocks.stored).toHaveBeenCalledOnce();
});

it("leaves Unit 1 on its existing classroom workflow", async () => {
  expect((await request({ unit: "1" })).status).toBe(404);
  expect(mocks.rows).not.toHaveBeenCalled();
});
