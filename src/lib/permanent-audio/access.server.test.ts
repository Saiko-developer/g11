import { describe, it, expect, vi, beforeEach } from "vitest";
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  admin: vi.fn(),
  rpc: vi.fn(),
  rows: vi.fn(),
  deleteAudioVersion: vi.fn(),
  sectionVersions: vi.fn(),
  save: vi.fn(),
  register: vi.fn(),
  insert: vi.fn(),
  updateSelection: vi.fn(),
  drafts: vi.fn(),
  deletedScripts: vi.fn(),
  scripts: vi.fn(),
  published: vi.fn(),
  move: vi.fn(),
  moveCatalog: vi.fn(),
  moveRetries: vi.fn(),
  queueVersions: vi.fn(),
}));
vi.mock("../api-guard.server", () => ({ requireUser: mocks.auth }));
vi.mock("../classroom/db.server", () => ({ classroomAdmin: mocks.admin }));
vi.mock(import("../classroom/manifest.server"), async (original) => ({
  ...(await original()),
  publishedLesson: mocks.published,
}));
vi.mock("./store.server", () => ({
  ...mocks,
  audioDb: () => ({
    rpc: mocks.rpc,
    from: (table: string) => ({
      upsert: mocks.register,
      insert: mocks.insert,
      select: (columns: string) => {
        if (table === "lesson_mp3_versions" && columns === "id,lesson_mp3_catalog!lesson_mp3_versions_clip_id_fkey!inner(grade,unit,section)") {
          const filters: Record<string, unknown> = {};
          const query = {
            eq: (field: string, value: unknown) => { filters[field] = value; return query; },
            in: (field: string, value: unknown) => { filters[field] = value; return query; },
            or: () => query,
            order: () => query,
            range: () => mocks.sectionVersions(filters),
          };
          return query;
        }
        if (table === "lesson_mp3_control" && columns === "vox_cloud_settings") {
          const read = async () => ({
            data: { vox_cloud_settings: { enabled: true } },
            error: null,
          });
          return { eq: () => ({ single: read, maybeSingle: read }) };
        }
        if (columns === "version_id,lesson_mp3_versions!inner(status)") {
          return { in: () => ({ neq: () => ({ eq: () => ({ eq: mocks.moveRetries }) }) }) };
        }
        if (table === "lesson_mp3_versions" && columns.startsWith("clip_id,")) {
          const query = {
            not: () => query,
            is: () => mocks.deletedScripts(),
          };
          return { in: () => query };
        }
        if (columns === "id") {
          return {
            in: (_column: string, ids: string[]) => ({
              not: () => mocks.drafts(ids),
              eq: () => mocks.moveCatalog(ids),
            }),
          };
        }
        const query = { eq: vi.fn(), not: vi.fn(), order: vi.fn(), limit: mocks.scripts };
        query.eq.mockReturnValue(query);
        query.not.mockReturnValue(query);
        query.order.mockReturnValue(query);
        return query;
      },
      update: (data: unknown) =>
        table === "lesson_mp3_jobs"
          ? mocks.move(data)
          : table === "lesson_mp3_versions"
            ? { in: () => ({ eq: () => mocks.queueVersions(data) }) }
            : {
                in: (_column: string, ids: string[]) => ({ select: () => mocks.updateSelection(ids, data) }),
                eq: (_column: string, id: string) => ({
                  select: () => ({ single: () => mocks.save(id, data) }),
                }),
              },
    }),
  }),
}));
import { audioManagerGet, audioManagerPost, archiveParts } from "./admin.server";
import { audioCatalog } from "./catalog.server";
import { AUDIO_DELETE_MIGRATION_MESSAGE, AudioDeletionUnavailableError } from "./types";
beforeEach(() => {
  vi.clearAllMocks();
  mocks.register.mockResolvedValue({ error: null });
  mocks.drafts.mockResolvedValue({ data: [], error: null });
  mocks.deletedScripts.mockResolvedValue({ data: [], error: null });
  mocks.moveRetries.mockResolvedValue({ data: [], error: null });
  mocks.queueVersions.mockResolvedValue({ error: null });
});
describe("audio management access and limits", () => {
  it("rejects anonymous preview, downloads and job actions before privileged reads", async () => {
    mocks.auth.mockResolvedValue(new Response("Sign in", { status: 401 }));
    for (const url of [
      "https://app/api/audio-manager",
      "https://app/api/audio-manager?version=123",
      "https://app/api/audio-manager?format=zip&grade=11",
      "https://app/api/audio-manager?scripts=1&grade=11&unit=1&section=grammar",
    ])
      expect((await audioManagerGet(new Request(url))).status).toBe(401);
    expect(
      (
        await audioManagerPost(
          new Request("https://app/api/audio-manager", {
            method: "POST",
            body: '{"action":"work"}',
          }),
        )
      ).status,
    ).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.rows).not.toHaveBeenCalled();
  });
  it("rejects active non-admin accounts on the server", async () => {
    mocks.auth.mockResolvedValue({ userId: "student" });
    mocks.admin.mockResolvedValue(false);
    expect((await audioManagerGet(new Request("https://app/api/audio-manager"))).status).toBe(403);
    const uploadUrl = "https://app/api/audio-manager?mp3=import&clip=pilot";
    expect((await audioManagerGet(new Request(uploadUrl))).status).toBe(403);
    expect((await audioManagerPost(new Request(uploadUrl, { method: "POST" }))).status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("requires confirmation before queueing paid work", async () => {
    mocks.auth.mockResolvedValue({ userId: "admin" });
    mocks.admin.mockResolvedValue(true);
    const response = await audioManagerPost(
      new Request("https://app/api/audio-manager", {
        method: "POST",
        body: '{"action":"enqueue","ids":["pilot"]}',
      }),
    );
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("splits grade downloads by both byte and file limits", () => {
    expect(
      archiveParts(Array.from({ length: 44 }, () => ({ bytes: 1000 }))).map((p) => p.length),
    ).toEqual([20, 20, 4]);
    expect(
      archiveParts([{ bytes: 20 }, { bytes: 20 }, { bytes: 20 }], 32).map((p) => p.length),
    ).toEqual([1, 1, 1]);
  });
});

const post = (body: Record<string, unknown>) =>
  audioManagerPost(
    new Request("https://app/api/audio-manager", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );

it.each([10, 11, 12])("lets admins save and regenerate a Grade %i script", async (grade) => {
  mocks.auth.mockResolvedValue({ userId: "admin" });
  mocks.admin.mockResolvedValue(true);
  mocks.save.mockResolvedValue({ error: null });
  mocks.published.mockResolvedValue(true);
  const clip = (await audioCatalog()).find(
    (c) =>
      c.grade === grade && c.section === "grammar" && (grade !== 11 || c.source === "classroom"),
  )!;
  const ids = [clip.id];
  expect(
    (await post({ action: "save-script", ids, script: "New script", confirmed: true })).status,
  ).toBe(200);
  expect(mocks.register).toHaveBeenCalledWith(
    expect.objectContaining({ id: clip.id, script_hash: clip.script_hash }),
    { onConflict: "id", ignoreDuplicates: true },
  );
  expect(mocks.save).toHaveBeenCalledWith(clip.id, { script_draft: "New script" });
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect((await post({ action: "regenerate", ids, confirmed: true })).status).toBe(200);
  expect(mocks.rpc).toHaveBeenCalledWith("lesson_mp3_regenerate", {
    p_clip: clip.id,
    p_user: "admin",
    p_engine: "gemini",
  });
  expect(mocks.published).toHaveBeenCalledTimes(grade <= 11 ? 1 : 0);
});

it("allows only a confirmed admin to delete a specific generated version", async () => {
  const id = "00000000-0000-4000-8000-000000000001";
  mocks.auth.mockResolvedValue({ userId: "admin" });
  mocks.admin.mockResolvedValue(false);
  expect((await post({ action: "delete-audio", ids: [id], confirmed: true })).status).toBe(403);
  mocks.admin.mockResolvedValue(true);
  expect((await post({ action: "delete-audio", ids: [id] })).status).toBe(400);
  expect(mocks.deleteAudioVersion).not.toHaveBeenCalled();
  expect((await post({ action: "delete-audio", ids: [id], confirmed: true })).status).toBe(200);
  expect(mocks.deleteAudioVersion.mock.calls).toEqual([[id, "admin"]]);
});

it("reports migration 0025 when the deletion service is unavailable", async () => {
  mocks.auth.mockResolvedValue({ userId: "admin" });
  mocks.admin.mockResolvedValue(true);
  mocks.deleteAudioVersion.mockRejectedValueOnce(
    new AudioDeletionUnavailableError(AUDIO_DELETE_MIGRATION_MESSAGE),
  );
  const result = await post({
    action: "delete-audio",
    ids: ["00000000-0000-4000-8000-000000000001"],
    confirmed: true,
  });
  expect(result.status).toBe(503);
  expect(await result.json()).toEqual({ error: AUDIO_DELETE_MIGRATION_MESSAGE });
});

it("keeps unit ZIPs scoped and grade backup parts ordered without mixing units", async () => {
  const { lessonArchiveParts } = await import("./admin.server");
  const items = [10, 2, 1, 2].map((unit, index) => ({
    bytes: 100,
    clip: { grade: 11, unit, lesson_id: `g11-u${unit}-grammar`, segment_order: 4 - index },
  }));
  const unit = lessonArchiveParts(items, 11, 2);
  expect(unit.map((part) => part.map((row) => row.clip.segment_order))).toEqual([[1, 3]]);
  const grade = lessonArchiveParts(items, 11);
  expect(grade.map((part) => part.map((row) => row.clip.unit))).toEqual([[1], [2, 2], [10]]);
});

it("lists the selected lesson's scripts using the shared draft and latest audio version", async () => {
  mocks.auth.mockResolvedValue({ userId: "admin" });
  mocks.admin.mockResolvedValue(true);
  const [first, second, third] = (await audioCatalog()).filter(
    (clip) => clip.grade === 10 && clip.unit === 2 && clip.section === "grammar",
  );
  mocks.scripts.mockResolvedValue({
    data: [
      { id: first.id, script_draft: "Saved in Audio Manager", versions: [{ script_text: "Old" }] },
      { id: second.id, script_draft: null, versions: [{ script_text: "Last revision" }] },
    ],
  });
  const result = await audioManagerGet(
    new Request("https://app/api/audio-manager?scripts=1&grade=10&unit=2&section=grammar"),
  );
  expect(result.status).toBe(200);
  expect(await result.json()).toMatchObject({
    clips: expect.arrayContaining([
      expect.objectContaining({ id: first.id, text: "Saved in Audio Manager", draft: true }),
      expect.objectContaining({ id: second.id, text: "Last revision", draft: false }),
      expect.objectContaining({ id: third.id, text: third.text, draft: false }),
    ]),
  });
  expect(mocks.rpc).not.toHaveBeenCalled();
});

it.each(["gemini", "voxcpm2"])(
  "queues saved drafts and deleted recordings' scripts using %s",
  async (engine) => {
    mocks.auth.mockResolvedValue({ userId: "admin" });
    mocks.admin.mockResolvedValue(true);
    mocks.published.mockResolvedValue(true);
    vi.stubEnv("AUDIO_LOCAL_WORKER_SECRET", "a".repeat(64));
    const [edited, deleted, original] = (await audioCatalog()).filter(
      (clip) => clip.grade === 10 && clip.unit === 2 && clip.section === "grammar",
    );
    mocks.drafts.mockResolvedValue({ data: [{ id: edited.id }], error: null });
    mocks.deletedScripts.mockResolvedValue({ data: [{ clip_id: deleted.id }], error: null });
    try {
      const result = await post({
        action: "enqueue",
        ids: [edited.id, deleted.id, original.id],
        confirmed: true,
        engine,
      });
      expect(result.status, await result.text()).toBe(200);
      expect(mocks.rpc).toHaveBeenNthCalledWith(1, "lesson_mp3_regenerate", {
        p_clip: edited.id,
        p_user: "admin",
        p_engine: engine,
      });
      expect(mocks.rpc).toHaveBeenNthCalledWith(2, "lesson_mp3_regenerate", {
        p_clip: deleted.id,
        p_user: "admin",
        p_engine: engine,
      });
      expect(mocks.rpc).toHaveBeenNthCalledWith(
        3,
        engine === "gemini" ? "lesson_mp3_enqueue" : "lesson_mp3_local_enqueue",
        { p_clip: original.id, p_user: "admin", p_regenerate: false },
      );
    } finally {
      vi.unstubAllEnvs();
    }
  },
);

it("moves only never-claimed Gemini job rows for the confirmed catalog selection", async () => {
  mocks.auth.mockResolvedValue({ userId: "admin" });
  const [clip, skipped] = (await audioCatalog()).filter((c) => c.grade === 10 && c.unit === 3);
  const payload = { action: "move-to-local", ids: [clip.id, skipped.id], engine: "voxcpm2" };
  vi.stubEnv("AUDIO_LOCAL_WORKER_SECRET", "a".repeat(64));
  try {
    mocks.admin.mockResolvedValue(false);
    expect((await post({ ...payload, confirmed: true })).status).toBe(403);
    mocks.admin.mockResolvedValue(true);
    expect((await post(payload)).status).toBe(400);
    expect(mocks.move).not.toHaveBeenCalled();

    mocks.moveCatalog.mockResolvedValue({ data: [{ id: clip.id }, { id: skipped.id }] });
    const update = {
      in: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      select: vi.fn().mockResolvedValue({ data: [{ id: "moved" }], error: null }),
    };
    mocks.move.mockReturnValue(update);
    const result = await post({ ...payload, confirmed: true });
    expect(result.status).toBe(200);
    expect((await result.json()).message).toMatch(/Moved 1.*1 were no longer eligible/);
    expect(mocks.move).toHaveBeenCalledWith(
      expect.objectContaining({ engine: "voxcpm2", progress: 0 }),
    );
    expect(update.in).toHaveBeenCalledWith("clip_id", [clip.id, skipped.id]);
    expect(update.eq.mock.calls).toEqual([
      ["engine", "gemini"],
      ["state", "queued"],
      ["attempts", 0],
      ["allow_generation", true],
    ]);
    expect(update.is.mock.calls).toEqual([
      ["token", null],
      ["lease_until", null],
    ]);
    expect(mocks.rpc).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});

it.each(["gemini", "voxcpm2_cloud"])(
  "can move a queued retry to %s without reusing its old lease or audio",
  async (engine) => {
    mocks.auth.mockResolvedValue({ userId: "admin" });
    mocks.admin.mockResolvedValue(true);
    mocks.published.mockResolvedValue(true);
    const clip = (await audioCatalog()).find((clip) => clip.grade === 10 && clip.unit === 2)!;
    mocks.moveCatalog.mockResolvedValue({ data: [{ id: clip.id }] });
    mocks.moveRetries.mockResolvedValue({ data: [{ version_id: "failed-version" }] });
    const update = {
      in: vi.fn().mockReturnThis(),
      neq: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockResolvedValue({ data: [{ id: "moved" }] }),
    };
    mocks.move.mockReturnValue(update);
    const result = await post({
      action: "move-queue",
      ids: [clip.id],
      confirmed: true,
      engine,
    });
    expect(result.status, await result.clone().text()).toBe(200);
    expect(await result.json()).toMatchObject({ moved: 1, skipped: 0 });
    expect(mocks.move).toHaveBeenCalledWith(
      expect.objectContaining({
        engine,
        ...(engine === "voxcpm2_cloud" ? { vox_cloud_settings: { enabled: true } } : {}),
        attempts: 0,
        token: null,
        lease_until: null,
        asset_token: expect.any(String),
        allow_generation: true,
        regenerate: true,
      }),
    );
    expect(update.neq).toHaveBeenCalledWith("engine", engine);
    expect(mocks.queueVersions).toHaveBeenCalledWith({ status: "queued", last_error: null });
    expect(update.eq.mock.calls).toEqual([["state", "queued"]]);
    expect(mocks.rpc).not.toHaveBeenCalled();
  },
);

it("allows only an admin to set a valid Mac queue scope or pause it", async () => {
  mocks.auth.mockResolvedValue({ userId: "admin" });
  mocks.save.mockResolvedValue({ error: null });
  const action = { action: "set-mac-queue-scope", confirmed: true };
  vi.stubEnv("AUDIO_LOCAL_WORKER_SECRET", "a".repeat(64));
  try {
    mocks.admin.mockResolvedValue(false);
    expect((await post({ ...action, macQueueScope: null })).status).toBe(403);
    mocks.admin.mockResolvedValue(true);
    expect((await post({ ...action, macQueueScope: { grade: 10, unit: 13 } })).status).toBe(400);
    expect((await post(action)).status).toBe(400);
    expect(mocks.save).not.toHaveBeenCalled();
    expect((await post({ ...action, macQueueScope: { grade: 10, unit: 3 } })).status).toBe(200);
    expect((await post({ ...action, macQueueScope: null })).status).toBe(200);
    expect(mocks.save.mock.calls).toEqual([
      [1, { local_grade: 10, local_unit: 3 }],
      [1, { local_grade: null, local_unit: null }],
    ]);
    expect(mocks.rpc).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});

it("saves a 20,000-character draft without cutting the text and rejects an oversized draft", async () => {
  mocks.auth.mockResolvedValue({ userId: "admin" });
  mocks.admin.mockResolvedValue(true);
  mocks.save.mockResolvedValue({ error: null });
  const clip = (await audioCatalog()).find((c) => c.grade === 12 && c.section === "grammar")!;
  const script = '“A” "B"။\n'.repeat(2000).padEnd(20_000, "x");
  const action = { action: "save-script", ids: [clip.id], confirmed: true };
  expect(script.length).toBe(20_000);
  expect((await post({ ...action, script })).status).toBe(200);
  expect(mocks.save).toHaveBeenCalledWith(clip.id, { script_draft: script });
  const oversized = await post({ ...action, script: script + "x" });
  expect(oversized.status).toBe(400);
  expect(await oversized.json()).toMatchObject({ error: expect.stringContaining("20,000") });
  expect(mocks.save).toHaveBeenCalledTimes(1);
});

it("adds a supplemental teaching clip without queueing audio and rejects non-admin writes", async () => {
  mocks.auth.mockResolvedValue({ userId: "account" });
  const body = { action: "add-script", confirmed: true, lesson: { grade: 12, unit: 12, section: "speaking" }, script: "Practise this sentence." };
  const submit = () => audioManagerPost(new Request("https://app/api/audio-manager", { method: "POST", body: JSON.stringify(body) }));
  mocks.admin.mockResolvedValue(false);
  expect((await submit()).status).toBe(403);
  expect(mocks.rpc).not.toHaveBeenCalled();
  mocks.admin.mockResolvedValue(true);
  mocks.rpc.mockResolvedValue("teaching-extra-new");
  expect((await submit()).status).toBe(201);
  expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("lesson_mp3_add_teaching_clip", {
    p_grade: 12, p_unit: 12, p_section: "speaking", p_script: "Practise this sentence.",
  });
});
it("removes and restores a canonical classroom clip without changing audio or script records", async () => {
  mocks.auth.mockResolvedValue({ userId: "admin" });
  mocks.admin.mockResolvedValue(true);
  mocks.updateSelection.mockImplementation(async (ids: string[]) => ({ data: ids.map((id) => ({ id })) }));
  const clip = (await audioCatalog()).find((clip) => clip.source === "classroom" && clip.grade === 10)!;
  for (const action of ["remove-script", "restore-script"]) {
    const response = await audioManagerPost(new Request("https://app/api/audio-manager", {
      method: "POST", body: JSON.stringify({ action, confirmed: true, ids: [clip.id] }),
    }));
    expect(response.status).toBe(200);
    expect(mocks.updateSelection).toHaveBeenLastCalledWith([clip.id], { removed_from_lesson: action === "remove-script" });
  }
  expect(mocks.deleteAudioVersion).not.toHaveBeenCalled();
});

it("lists added narration and removal state in sections lacking compiled teaching scripts", async () => {
  mocks.auth.mockResolvedValue({ userId: "admin" });
  mocks.admin.mockResolvedValue(true);
  mocks.scripts.mockResolvedValue({
    data: [{
      id: "teaching-extra-existing",
      grade: 11,
      unit: 12,
      section: "listening",
      lesson_id: "g11-u12-listening-supplemental",
      segment_id: "existing",
      segment_order: 1,
      script_hash: "original-hash",
      script_version: "supplemental-v1",
      authored_script: "Original supplemental narration.",
      script_draft: null,
      removed_from_lesson: true,
      versions: [{ script_text: "Edited supplemental narration." }],
    }],
  });
  const response = await audioManagerGet(new Request("https://app/api/audio-manager?scripts=1&grade=11&unit=12&section=listening"));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    clips: [{
      id: "teaching-extra-existing",
      source: "supplemental",
      order: 1,
      removed: true,
      text: "Edited supplemental narration.",
    }],
  });
});

it("persists an added clip under its existing title using the 0038 catalog", async () => {
  const { getUnitLesson } = await import("../classroom/unit-course");
  const lesson = getUnitLesson(12, 1, "reading")!;
  mocks.auth.mockResolvedValue({ userId: "admin" });
  mocks.admin.mockResolvedValue(true);
  mocks.insert.mockResolvedValue({ error: null });
  const submit = (segmentId: string) => audioManagerPost(new Request("https://app/api/audio-manager", {
    method: "POST",
    body: JSON.stringify({
      action: "add-script", confirmed: true, lesson: { grade: 12, unit: 1, section: "reading" },
      parent: { lessonId: lesson.id, segmentId }, script: "Extra narration.",
    }),
  }));
  expect((await submit(lesson.segments[0].id)).status).toBe(201);
  expect(mocks.insert).toHaveBeenCalledOnce();
  expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({
    segment_id: "title:" + lesson.id + ":" + lesson.segments[0].id,
    authored_script: "Extra narration.",
    lesson_id: "g12-u1-reading-supplemental",
  }));
  expect((await submit("no-such-title")).status).toBe(409);
  expect(mocks.insert).toHaveBeenCalledOnce();
  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("validates all selected clips before bulk removal and updates only the visibility flag", async () => {
  const clips = (await audioCatalog()).filter((clip) =>
    clip.grade === 12 && clip.unit === 1 && clip.section === "reading");
  const ids = clips.slice(0, 4).map((clip) => clip.id);
  mocks.auth.mockResolvedValue({ userId: "admin" });
  mocks.admin.mockResolvedValue(true);
  mocks.updateSelection.mockImplementation(async (ids: string[]) => ({ data: ids.map((id) => ({ id })) }));
  const submit = (ids: string[]) => audioManagerPost(new Request("https://app/api/audio-manager", {
    method: "POST",
    body: JSON.stringify({ action: "remove-script", confirmed: true,
      lesson: { grade: 12, unit: 1, section: "reading" }, ids }),
  }));
  expect((await submit([...ids, "missing"])).status).toBe(409);
  expect(mocks.register).not.toHaveBeenCalled();
  const response = await submit(ids);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ updated: ids });
  expect(mocks.updateSelection).toHaveBeenCalledExactlyOnceWith(ids, { removed_from_lesson: true });
  expect(mocks.deleteAudioVersion).not.toHaveBeenCalled();
});

it("reports only rows the database actually returned for a removal batch", async () => {
  const ids = (await audioCatalog()).filter((clip) => clip.lesson_id === "g12-u1-reading").slice(0, 3)
    .map((clip) => clip.id);
  mocks.auth.mockResolvedValue({ userId: "admin" });
  mocks.admin.mockResolvedValue(true);
  mocks.updateSelection.mockResolvedValue({ data: [{ id: ids[0] }, { id: ids[2] }] });
  const response = await post({ action: "remove-script", ids: ids.slice(0, 2), confirmed: true });
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ updated: [ids[0]] });
  expect(mocks.updateSelection).toHaveBeenCalledWith(ids.slice(0, 2), { removed_from_lesson: true });
});

it("previews and deletes only confirmed, saved audio versions from the exact section", async () => {
  const ids = ["00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002"];
  const lesson = { grade: 12, unit: 1, section: "reading" };
  mocks.auth.mockResolvedValue({ userId: "admin" });
  mocks.admin.mockResolvedValue(true);
  mocks.sectionVersions.mockResolvedValue({ data: ids.map((id) => ({ id })), error: null });
  mocks.deleteAudioVersion.mockResolvedValue(undefined);
  const list = await post({ action: "list-section-audio-deletion", lesson });
  expect(await list.json()).toEqual({ ids });
  expect(mocks.sectionVersions).toHaveBeenCalledWith({
    "lesson_mp3_catalog.grade": 12,
    "lesson_mp3_catalog.unit": 1,
    "lesson_mp3_catalog.section": "reading",
    status: ["pending", "approved", "rejected"],
  });
  expect(mocks.deleteAudioVersion).not.toHaveBeenCalled();
  expect((await post({ action: "delete-section-audio", lesson, ids })).status).toBe(400);
  mocks.admin.mockResolvedValue(false);
  expect((await post({ action: "delete-section-audio", lesson, ids, confirmed: true })).status).toBe(403);
  mocks.admin.mockResolvedValue(true);
  mocks.sectionVersions.mockResolvedValueOnce({ data: [{ id: ids[0] }], error: null });
  expect((await post({ action: "delete-section-audio", lesson, ids, confirmed: true })).status).toBe(409);
  expect(mocks.deleteAudioVersion).not.toHaveBeenCalled();

  mocks.deleteAudioVersion.mockRejectedValueOnce(new Error("Retry storage deletion."));
  const result = await post({ action: "delete-section-audio", lesson, ids, confirmed: true });
  expect(await result.json()).toEqual({
    deleted: 1,
    failures: [{ id: ids[0], error: "Retry storage deletion." }],
  });
  expect(mocks.deleteAudioVersion.mock.calls).toEqual([[ids[0], "admin"], [ids[1], "admin"]]);
});

it("inserts a supplemental clip with an explicit anchor and no audio work", async () => {
  mocks.auth.mockResolvedValue({ userId: "admin" });
  const lesson = { grade: 12, unit: 2, section: "reading" };
  const body = { action: "insert-script", lesson, ids: ["teaching-extra-original"], side: "after",
    script: "Explain the grammar pattern.", confirmed: true };
  mocks.admin.mockResolvedValue(false);
  expect((await post(body)).status).toBe(403);
  mocks.admin.mockResolvedValue(true);
  expect((await post({ ...body, confirmed: false })).status).toBe(400);
  expect((await post({ ...body, ids: ["compiled-clip"] })).status).toBe(400);
  expect((await post({ ...body, side: "anywhere" })).status).toBe(400);
  expect(mocks.rpc).not.toHaveBeenCalled();
  mocks.rpc.mockResolvedValueOnce({ data: "teaching-extra-inserted", error: null });
  const response = await post(body);
  expect(response.status).toBe(201);
  expect(await response.json()).toMatchObject({ id: "teaching-extra-inserted" });
  expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("lesson_mp3_insert_teaching_clip", {
    p_grade: 12, p_unit: 2, p_section: "reading", p_anchor: "teaching-extra-original",
    p_side: "after", p_script: "Explain the grammar pattern.",
  });
  expect(mocks.deleteAudioVersion).not.toHaveBeenCalled();
  expect(mocks.save).not.toHaveBeenCalled();
  expect(mocks.register).not.toHaveBeenCalled();
});

it("reports stale anchors and a missing insertion migration without an append fallback", async () => {
  mocks.auth.mockResolvedValue({ userId: "admin" });
  mocks.admin.mockResolvedValue(true);
  const body = { action: "insert-script", lesson: { grade: 12, unit: 2, section: "reading" },
    ids: ["teaching-extra-original"], side: "before", script: "New explanation.", confirmed: true };
  mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "PT409", message: "Reload Teaching Setup." } });
  expect((await post(body)).status).toBe(409);
  mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } });
  const response = await post(body);
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ error: expect.stringContaining("0057") });
  expect(mocks.rpc).toHaveBeenCalledTimes(2);
  expect(mocks.insert).not.toHaveBeenCalled();
});
