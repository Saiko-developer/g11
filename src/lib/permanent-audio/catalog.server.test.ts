import { it, expect } from "vitest";
import { audioCatalog, canEditAudioScript } from "./catalog.server";
it("inventories canonical authored clips without changing scripts or generating audio", async () => {
  const clips = await audioCatalog();
  expect(new Set(clips.map((c) => c.id)).size).toBe(clips.length);
  expect(clips.filter((c) => c.source === "walkthrough")).toHaveLength(249);
  for (let unit = 1; unit <= 12; unit++) {
    const enabled = clips.filter((c) => c.pilot && c.unit === unit);
    expect(enabled.some((c) => c.grade === 10 && c.source === "classroom")).toBe(true);
    expect(enabled.some((c) => c.source === "walkthrough")).toBe(true);
    expect(enabled.some((c) => c.source === "classroom")).toBe(true);
  }
  expect(clips.filter((c) => c.pilot && c.grade === 11).every((c) => c.section === "grammar")).toBe(
    true,
  );
  expect(clips.filter((c) => c.pilot && c.source === "walkthrough")).toHaveLength(249);
  expect(
    clips.filter((c) => c.source === "classroom" && c.grade === 10 && c.section === "grammar"),
  ).toHaveLength(196);
  const unit2 = clips.filter((c) => c.lesson_id === "g10-u2-grammar");
  expect(unit2).toHaveLength(16);
  expect(unit2.slice(1, 6).map((c) => c.part)).toEqual(
    [1, 2, 3, 4, 5].map((number) => ({ clip: 2, number, total: 5 })),
  );
  expect(unit2.filter((c) => !c.part)).toHaveLength(11);
  expect(
    clips.filter((c) => c.source === "classroom" && c.grade === 11 && c.section === "grammar"),
  ).toHaveLength(148);
  expect(
    clips.every((c) => /^[a-f0-9]{64}$/.test(c.script_hash) && c.text.trim() && c.script_version),
  ).toBe(true);
});

it("registers every authored Grade 12 grammar unit and exposes the right editable clips", async () => {
  const clips = await audioCatalog();
  const grade12 = clips.filter((clip) => clip.source === "grade12-grammar");
  expect([...new Set(grade12.map((clip) => clip.unit))]).toEqual(
    Array.from({ length: 12 }, (_, index) => index + 1),
  );
  expect(grade12.every((clip) => clip.pilot && clip.text.length <= 900 && !clip.legacy_path)).toBe(
    true,
  );
  for (const clip of clips) {
    expect(canEditAudioScript(clip)).toBe(!(clip.grade === 12 && clip.unit === 1 && clip.source === "classroom"));
  }
});

it("places supplemental narration after the right title in the real Reading sequence", async () => {
  const { clipDisplayPositions } = await import("./clip-order");
  const { supplementalClip } = await import("./catalog.server");
  const authored = (await audioCatalog()).filter((clip) => clip.lesson_id === "g12-u1-reading");
  const starter = authored[0];
  const firstTitle = authored.filter((clip) => clip.teachingTitle === starter.teachingTitle);
  const following = authored[firstTitle.length];
  const added = ["teaching-extra-newer", "teaching-extra-older"].flatMap((id) =>
    supplementalClip({
      id, grade: 12, unit: 1, section: "reading",
      lesson_id: "g12-u1-reading-supplemental",
      segment_order: 1, segment_id: "title:" + starter.teachingTitle,
      script_hash: id, script_version: "supplemental-v1", authored_script: id, approved_version: null,
    }),
  );
  const positions = clipDisplayPositions([...added, ...authored.slice().reverse()], new Map([
    ["teaching-extra-older", "2026-12-01T00:00:00Z"],
    ["teaching-extra-newer", "2026-12-02T00:00:00Z"],
  ]));
  expect([...positions.keys()].slice(0, firstTitle.length + 3)).toEqual([
    ...firstTitle.map((clip) => clip.id), "teaching-extra-older", "teaching-extra-newer", following.id,
  ]);
  expect(positions.get(added[0].id)).toEqual({
    displayLessonId: starter.lesson_id,
    displayOrder: firstTitle.length + 2,
  });
});
