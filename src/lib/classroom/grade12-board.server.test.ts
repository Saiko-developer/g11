import {
  grade12ReadingSplitLesson,
  grade12ReadingSplitScriptVersion,
} from "./grade12-reading-split";
import { createHash } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import { boardSupportSchema } from "./grade12-board";
import { grade12BoardSection, grade12PublishedBoard, grade12SupportReview } from "./grade12-board.server";

const mock = vi.hoisted(() => ({
  catalog: vi.fn(),
  abortSignal: vi.fn(),
  filter: vi.fn(),
  authored: vi.fn(),
  publications: vi.fn(),
  drafts: vi.fn(),
  support: vi.fn(),
  admin: vi.fn(),
  write: vi.fn(),
  generate: vi.fn(),
  syntheticMp3: Uint8Array.from(
    { length: 417 * 160 },
    (_, offset) => [0xff, 0xfb, 0x90, 0x00][offset % 417] ?? 0,
  ),
  stored: vi.fn(),
  sourceClip: vi.fn(),
}));
vi.mock("./teaching-script-generation.server", () => ({
  generateGrade12BoardSupport: mock.generate,
}));
vi.mock("./db.server", () => ({ classroomAdmin: mock.admin }));
vi.mock("@/lib/permanent-audio/catalog.server", () => ({
  audioCatalog: async () => mock.authored(),
  usesTeachingScriptReview: (clip: {source: string; unit: number}) => clip.source === "classroom" && clip.unit === 1,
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
        not: (...args: unknown[]) => { mock.filter(table, ...args); return query; },
        or: (...args: unknown[]) => { mock.filter(table, ...args); return query; },
        abortSignal: (signal: AbortSignal) => { mock.abortSignal(table, signal); return query; },
        order: () => query,
        limit: () => query,
        maybeSingle: () =>
          Promise.resolve(
            table === "classroom_publications"
              ? mock.publications()
              : table === "classroom_script_drafts"
                ? mock.drafts()
                : table === "lesson_mp3_catalog" ? mock.sourceClip() : { data: null, error: null },
          ),
        then: (resolve: (value: unknown) => void) => Promise.resolve(read()).then(resolve),
        upsert: mock.write,
      };
      return query;
    },
  }),
  stored: mock.stored,
}));

const id = "teaching-extra-test";
const script = "Exact saved oral text.";
const narrationHash = createHash("sha256").update(script).digest("hex");
const readingVersion = "d942f10f-b6fa-4d36-a712-d0e8360332ea";
vi.mock("@/data/classroom/grade12-unit1-reading-board-notes.json", async () => {
  const { createHash } = await import("node:crypto");
  return {
    default: [
      {
        versionId: "d942f10f-b6fa-4d36-a712-d0e8360332ea",
        narrationHash: createHash("sha256").update("Exact saved oral text.").digest("hex"),
        archiveOrder: 2,
        audioSha256: createHash("sha256").update(mock.syntheticMp3).digest("hex"),
        cues: [
          {
            id: "first",
            stage: "explanation",
            title: "Two sentences",
            sentenceIds: ["p1s1", "p1s2"],
            notes: ["Combined explanation"],
            focus: [],
            formulas: [],
          },
          {
            id: "third",
            stage: "english",
            title: "Third sentence",
            sentenceIds: ["p1s3"],
            notes: [],
            focus: [],
            formulas: [],
          },
        ],
      },
    ],
  };
});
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
  mock.authored.mockReturnValue([]);
  mock.publications.mockReturnValue({ data: null, error: null });
  mock.drafts.mockReturnValue({ data: null, error: null });
  mock.catalog.mockReturnValue({ data: [row] });
  mock.support.mockReturnValue({ data: [{ clip_id: id, narration_hash: narrationHash, support }] });
  mock.write.mockResolvedValue({ error: null });
  mock.admin.mockResolvedValue(true);
});

it("loads Unit 6 Grammar progress in parallel and keeps exact current board and audio status", async () => {
  let finishCatalog!: (result: unknown) => void;
  mock.catalog.mockReturnValue(new Promise(resolve => { finishCatalog = resolve; }));
  const signal = new AbortController().signal;
  const pending = grade12BoardSection(6, "grammar", true, false, signal);
  await Promise.resolve();
  expect(mock.support).toHaveBeenCalledOnce();
  expect(mock.drafts).not.toHaveBeenCalled();
  expect(mock.abortSignal.mock.calls).toEqual([
    ["lesson_mp3_catalog", signal],
    ["grade12_classroom_board_support", signal],
  ]);
  expect(mock.filter).toHaveBeenCalledWith("lesson_mp3_catalog", "removed_from_lesson", "is", true);
  expect(mock.filter).toHaveBeenCalledWith(
    "grade12_classroom_board_support", "support->>kind.is.null,support->>kind.neq.reading-timing",
  );
  finishCatalog({ data: [{ ...row, unit: 6, section: "grammar" }] });
  expect(await pending).toMatchObject([
    { id, narrationHash, support, registered: true, audioApproved: true },
  ]);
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

it("keeps the full approved recording out of a split lesson until the shortened clip is approved", async () => {
  const firstPart = "Exact saved";
  const secondPart = " oral text.";
  const nextId = "teaching-extra-continuation";
  const firstRow = { ...row, split_source: true, script_draft: firstPart };
  const nextRow = {
    ...row, id: nextId, segment_order: 2, authored_script: secondPart,
    approved_version: "continuation-audio",
    approved: { ...row.approved, id: "continuation-audio", clip_id: nextId, script_text: secondPart },
  };
  const hash = (text: string) => createHash("sha256").update(text).digest("hex");
  mock.support.mockReturnValue({
    data: [
      { clip_id: id, narration_hash: narrationHash, support },
      { clip_id: id, narration_hash: hash(firstPart), support },
      { clip_id: nextId, narration_hash: hash(secondPart), support },
    ],
  });
  mock.catalog.mockReturnValue({ data: [firstRow, nextRow] });
  await expect(grade12PublishedBoard(12, "speaking")).resolves.toBeNull();

  mock.catalog.mockReturnValue({
    data: [{ ...firstRow, approved: { ...row.approved, script_text: firstPart } }, nextRow],
  });
  expect((await grade12PublishedBoard(12, "speaking"))?.narration)
    .toEqual([firstPart, secondPart]);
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
  expect(mock.write).toHaveBeenCalledWith([expect.objectContaining({ clip_id: id, support, narration_hash: expect.not.stringMatching(new RegExp(createHash("sha256").update(saved).digest("hex"))) })], { onConflict: "clip_id,narration_hash" });
});

it("keeps timing drafts private and reloads approved timings only for the matching recording", async () => {
  const mp3 = mock.syntheticMp3;
  const approved = {
    ...row.approved,
    id: readingVersion,
    duration: 4,
    bytes: mp3.byteLength,
  };
  const readingRow = {
    ...row,
    unit: 1,
    section: "reading",
    lesson_id: "g12-u1-reading",
    approved_version: readingVersion,
    approved,
  };
  mock.catalog.mockReturnValue({ data: [readingRow] });
  mock.stored.mockResolvedValue(mp3);
  const rows = [{ clip_id: id, narration_hash: narrationHash, support }];
  mock.support.mockImplementation(() => ({ data: rows }));
  mock.write.mockImplementation(async (records: typeof rows) => {
    for (const record of records) {
      const index = rows.findIndex((item) => item.narration_hash === record.narration_hash);
      if (index < 0) rows.push(record);
      else rows[index] = record;
    }
    return { error: null };
  });
  const url = "https://test.invalid/api/teaching-script?mode=board-support&unit=1&skill=reading";
  const get = async () =>
    (await (await grade12SupportReview(new Request(url), "teacher")).json()).clips[0];
  const entry = await get();
  const submit = (action: string, fields: object) =>
    grade12SupportReview(
      new Request(url, {
        method: "POST",
        body: JSON.stringify({
          action,
          clip: id,
          narrationHash,
          versionId: readingVersion,
          cueVersion: entry.readingTiming.cueVersion,
          ...fields,
        }),
      }),
      "teacher",
    );
  const before = await grade12PublishedBoard(1, "reading");
  expect(before?.lesson.approvedAudioDurations).toEqual({0:4});
  expect(before?.lesson.readingBoards).toBeUndefined();
  expect((await submit("generate", {})).status).toBe(409);
  expect(mock.generate).not.toHaveBeenCalled();
  expect((await submit("save-timing", { times: [0, null] })).status).toBe(200);
  expect((await get()).readingTiming.draft).toEqual([0, null]);
  expect(rows.every((item) => boardSupportSchema.safeParse(item.support).success)).toBe(true);
  expect((await grade12PublishedBoard(1, "reading"))?.lesson.readingBoards).toBeUndefined();
  for (const times of [[0, null], [0, -1], [0, 0], [0, 4], [0]]) {
    expect((await submit("approve-timing", { times })).status).toBe(400);
  }
  expect(
    (await submit("approve-timing", { times: [0, 1.123], cueVersion: "b".repeat(64) })).status,
  ).toBe(409);
  const changed = mp3.slice();
  changed[10] = 0x12;
  mock.stored.mockResolvedValueOnce(changed);
  expect((await submit("approve-timing", { times: [0, 1.123] })).status).toBe(409);
  expect((await submit("approve-timing", { times: [0, 1.123] })).status).toBe(200);
  expect((await submit("save-timing", { times: [0, null] })).status).toBe(200);
  expect((await get()).readingTiming.draft).toEqual([0, null]);
  const after = await grade12PublishedBoard(1, "reading");
  expect(after?.lesson.version).toBe(before?.lesson.version);
  expect(after?.lesson.existingAudio).toEqual(before?.lesson.existingAudio);
  expect(after?.lesson.readingBoards?.[0].map((cue) => cue.startSeconds)).toEqual([0, 1.123]);
  mock.catalog.mockReturnValue({
    data: [
      {
        ...readingRow,
        approved_version: "replacement",
        approved: { ...approved, id: "replacement" },
      },
    ],
  });
  expect((await grade12PublishedBoard(1, "reading"))?.lesson.readingBoards).toBeUndefined();
});

it("keeps the original Reading board until every split clip has reviewed notes and its published audio", async () => {
  const texts = grade12ReadingSplitLesson.authoredNarration!;
  const original = { ...row, unit: 1, section: "reading", lesson_id: "g12-u1-reading" };
  const replacements = texts.map((text, index) => {
    const clipId = `classroom-split-${index}`;
    const versionId = `audio-split-${index}`;
    return {
      ...original,
      id: clipId,
      authored_script: undefined,
      segment_order: index + 1,
      script_version: grade12ReadingSplitScriptVersion,
      approved_version: versionId,
      approved: { ...original.approved, id: versionId, clip_id: clipId, script_text: text },
      text,
      source: "classroom",
    };
  });
  mock.authored.mockReturnValue(replacements);
  mock.catalog.mockReturnValue({ data: [original, ...replacements] });
  mock.generate.mockResolvedValue(support);
  const generate = (clip: string, split = false) =>
    grade12SupportReview(
      new Request(
        `https://test.invalid/api/teaching-script?mode=board-support&unit=1&skill=reading${split ? "&layout=split" : ""}`,
        { method: "POST", body: JSON.stringify({ action: "generate", clip }) },
      ),
      "teacher",
    );
  expect((await generate(original.id)).status).toBe(409);
  expect((await generate(original.id, true)).status).toBe(409);
  expect(mock.generate).not.toHaveBeenCalled();
  const generated = await generate(replacements[1].id, true);
  expect(generated.status).toBe(200);
  expect(await generated.json()).toEqual({
    support,
    narrationHash: createHash("sha256").update(texts[1]).digest("hex"),
  });
  expect(mock.generate).toHaveBeenCalledExactlyOnceWith(
    texts[1],
    "reading",
    expect.any(AbortSignal),
    1,
  );
  expect(mock.write).not.toHaveBeenCalled();

  const originalSupport = { clip_id: id, narration_hash: narrationHash, support };
  const newSupport = replacements.map(({ id: clip_id, text }) => ({
    clip_id,
    narration_hash: createHash("sha256").update(text).digest("hex"),
    support,
  }));
  const getSplitReview = async () => {
    const response = await grade12SupportReview(
      new Request(
        "https://test.invalid/api/teaching-script?mode=board-support&unit=1&skill=reading&layout=split",
      ),
      "teacher",
    );
    expect(response.status).toBe(200);
    return (await response.json()).clips;
  };
  mock.support.mockReturnValue({ data: [originalSupport] });
  const review = await getSplitReview();
  expect(
    review.slice(0, 15).every((clip: { preparedDraft?: unknown }) => !clip.preparedDraft),
  ).toBe(true);
  expect(
    review.slice(15).map((clip: { order: number; support: unknown; preparedDraft?: unknown }) => {
      expect(clip.support).toBeNull();
      expect(boardSupportSchema.safeParse(clip.preparedDraft).success).toBe(true);
      return clip.order;
    }),
  ).toEqual([16, 17, 18, 19, 20, 21, 22, 23, 24]);

  mock.catalog.mockReturnValue({
    data: [
      original,
      ...replacements.map((clip, index) =>
        index === 15 ? { ...clip, script_draft: "New narration awaiting notes" } : clip,
      ),
    ],
  });
  const edited = await getSplitReview();
  expect(edited[15].preparedDraft).toBeUndefined();
  expect(edited[15].preparedDraftOutdated).toBe(true);

  const reformatted = texts.map((text) => text.trim().replace(/\n/g, "\r\n"));
  mock.catalog.mockReturnValue({ data: [original] });
  mock.drafts.mockReturnValue({ data: { narration: reformatted } });
  const beforePreparation = await getSplitReview();
  expect(beforePreparation).toHaveLength(24);
  expect(beforePreparation[15]).toMatchObject({
    order: 16,
    registered: false,
    text: reformatted[15],
    narrationHash: createHash("sha256").update(reformatted[15]).digest("hex"),
  });
  expect(beforePreparation[15].preparedDraft).toEqual(review[15].preparedDraft);
  expect((await grade12PublishedBoard(1, "reading"))?.narration).toEqual([script]);
  mock.drafts.mockReturnValue({ data: null, error: null });
  mock.catalog.mockReturnValue({ data: [original, ...replacements] });
  mock.support.mockReturnValue({ data: [originalSupport, ...newSupport] });
  const approved = await getSplitReview();
  expect(approved[15].preparedDraft).toBeUndefined();
  expect(approved[15].support).toEqual(support);
  expect((await grade12PublishedBoard(1, "reading"))?.narration).toEqual([script]);
  mock.publications.mockReturnValue({
    data: {
      narration: texts,
      audio_versions: replacements.map((clip) => clip.approved_version),
    },
  });
  mock.support.mockReturnValue({ data: [originalSupport, ...newSupport.slice(1)] });
  expect((await grade12PublishedBoard(1, "reading"))?.narration).toEqual([script]);
  mock.support.mockReturnValue({ data: [originalSupport, ...newSupport] });
  expect((await grade12PublishedBoard(1, "reading"))?.narration).toEqual(texts);
});

it("loads prepared Unit 2 Reading notes only for the exact saved narration in admin review", async () => {
  const unit2Clip = {
    ...row,
    id: "teaching-extra-efa38644-3d38-41d8-917d-ba13b715edaf",
    approved: null,
    approved_version: null,
    unit: 2,
    section: "reading",
    lesson_id: "g12-u2-reading-supplemental",
    authored_script: "Thus,ထို့ကြောင့်၊ happinessပျော်ရွှင်ခြင်း ဆိုတာဟာ is a difficult concept to measure,တိုင်းတာဖို့ ခက်ခဲတဲ့ သဘောတရား တစ်ခု ဖြစ်ပါတယ်၊ because it is not constant.ဘာလို့လဲဆိုတော့ အဲဒီပျော်ရွှင်ခြင်းဟာ အမြဲတမ်း တည်ငြိမ်နေတဲ့ အရာ မဟုတ်လို့ပဲ ဖြစ်ပါတယ်။\nဒီဝါကျအစမှာ ရလဒ်ပြ Adverb ဖြစ်တဲ့ Thus ကို ကော်မာခံ သုံးထားပြီး a difficult concept နောက်မှာ Adjective ကို အထူးပြုတဲ့ Infinitive ဖြစ်တဲ့ to measure ကို တွဲသုံးထားကာ ဝါကျအဆုံးမှာ because clause ကို ချိတ်ဆက်ထားပါတယ်။\n",
  };
  mock.catalog.mockReturnValue({ data: [unit2Clip] });
  const [adminClip] = await grade12BoardSection(2, "reading", true);
  expect(adminClip.support).toBeNull();
  expect(adminClip).toMatchObject({
    preparedDraft: {
      currentSentence: { english: "Thus, happiness is a difficult concept to measure, because it is not constant." },
    },
  });
  expect((await grade12BoardSection(2, "reading"))[0]).not.toHaveProperty("preparedDraft");

  mock.catalog.mockReturnValue({ data: [{ ...unit2Clip, script_draft: "Changed narration" }] });
  const [changed] = await grade12BoardSection(2, "reading", true);
  expect(changed).toHaveProperty("preparedDraftOutdated", true);
  expect(changed).not.toHaveProperty("preparedDraft");
});

it("loads Unit 3 Reading prepared notes only for matching narration and preserves reviewed support", async () => {
  const unit3Script = "Diet အစားအသောက် ဆိုတာ is the food we consume regularly ကျွန်ုပ်တို့ နေ့စဉ် ပုံမှန် စားသုံးနေတဲ့ အစားအစာ ဖြစ်ပါတယ်။\nဒီဝါကျမှာ food နဲ့ we ကြားမှာ which သို့မဟုတ် that ကို မြှုပ်ထားတာ ဖြစ်လို့ ကျွန်ုပ်တို့ ပုံမှန် စားသုံးသော အစားအစာ ဆိုပြီး အနောက်ကနေ အရှေ့ကို ပြန်အထူးပြု ဘာသာပြန်ရပါတယ်။ consume က စားသုံးသည်၊ regularly က ပုံမှန်အားဖြင့် ဖြစ်ပါတယ်။\n";
  const unit3Id = "teaching-extra-d381f0bb-9783-4262-afb9-6d9d6344d767";
  const unit3Hash = createHash("sha256").update(unit3Script).digest("hex");
  const unit3Clip = {
    ...row,
    id: unit3Id,
    approved: null,
    approved_version: null,
    unit: 3,
    section: "reading",
    lesson_id: "g12-u3-reading-supplemental",
    authored_script: unit3Script,
  };
  mock.catalog.mockReturnValue({ data: [unit3Clip] });
  const [adminClip] = await grade12BoardSection(3, "reading", true);
  expect(adminClip.support).toBeNull();
  expect(adminClip.narrationHash).toBe(unit3Hash);
  expect(adminClip).toMatchObject({
    preparedDraft: {
      currentSentence: { english: "Diet is the food we consume regularly." },
    },
  });
  expect((await grade12BoardSection(3, "reading"))[0]).not.toHaveProperty("preparedDraft");
  mock.support.mockReturnValue({ data: [{ clip_id: unit3Id, narration_hash: unit3Hash, support }] });
  const [reviewed] = await grade12BoardSection(3, "reading", true);
  expect(reviewed.support).toEqual(support);
  expect((reviewed as { preparedDraft?: unknown }).preparedDraft).toEqual(
    (adminClip as { preparedDraft?: unknown }).preparedDraft,
  );
  mock.support.mockReturnValue({ data: [] });
  mock.catalog.mockReturnValue({ data: [{ ...unit3Clip, script_draft: "Changed narration" }] });
  const [changed] = await grade12BoardSection(3, "reading", true);
  expect(changed).toHaveProperty("preparedDraftOutdated", true);
  expect(changed).not.toHaveProperty("preparedDraft");
});

it("reloads generated drafts without publishing them and supports explicit bulk approval", async () => {
  const rows: { clip_id: string; narration_hash: string; support: typeof support }[] = [];
  mock.support.mockImplementation(() => ({ data: rows }));
  mock.generate.mockResolvedValue(support);
  mock.write.mockImplementation(async (records) => {
    for (const record of Array.isArray(records) ? records : [records]) {
      const index = rows.findIndex(item => item.clip_id === record.clip_id && item.narration_hash === record.narration_hash);
      if (index < 0) rows.push(record); else rows[index] = record;
    }
    return { error: null };
  });
  const url = "https://test.invalid/api/teaching-script?mode=board-support&unit=12&skill=speaking";
  const submit = (body: object) => grade12SupportReview(new Request(url, { method: "POST", body: JSON.stringify(body) }), "teacher");
  expect((await submit({ action: "generate", clip: id })).status).toBe(200);
  expect(rows[0].narration_hash).not.toBe(narrationHash);
  expect(await grade12PublishedBoard(12, "speaking")).toBeNull();
  const listing = await grade12SupportReview(new Request(url), "teacher");
  expect((await listing.json()).clips[0]).toMatchObject({ support: null, generatedDraft: support });
  expect((await submit({ action: "approve-generated-batch", drafts: [{ clip: id, narrationHash: "a".repeat(64), support }] })).status).toBe(409);
  expect((await submit({ action: "approve-generated-batch", drafts: [{ clip: id, narrationHash, support }] })).status).toBe(200);
  expect((await grade12PublishedBoard(12, "speaking"))?.support).toEqual([support]);
  expect((await submit({ action: "approve-generated-batch", drafts: [{ clip: id, narrationHash, support }] })).status).toBe(409);
});

it("displays a single approved Studio fallback through the existing classroom builder", async () => {
  const token = "p".repeat(48);
  for (const [name, value] of Object.entries({
    OWL_WHITEBOARD_PILOT: "true", OWL_WHITEBOARD_PILOT_UNIT: "12",
    OWL_WHITEBOARD_PILOT_SECTION: "speaking", OWL_WHITEBOARD_PILOT_CLIP: id,
    OWL_WHITEBOARD_PILOT_HASH: narrationHash, OWL_WHITEBOARD_PILOT_READ_TOKEN: token,
    OWL_WHITEBOARD_PILOT_STUDIO_ORIGIN: "https://studio.example",
  })) vi.stubEnv(name, value);
  const remote = { title: "Studio cue", notes: ["Student-facing board"], focus: [], formulas: [] };
  const fetchBoard = vi.fn().mockImplementation(async () => Response.json({
    unit: 12, skill: "speaking", clip: id, hash: narrationHash, support: remote,
  }));
  vi.stubGlobal("fetch", fetchBoard);
  try {
    // Existing local support wins, with no remote request.
    expect((await grade12PublishedBoard(12, "speaking"))?.support).toEqual([support]);
    expect(fetchBoard).not.toHaveBeenCalled();
    mock.support.mockReturnValue({ data: [] });
    const published = await grade12PublishedBoard(12, "speaking");
    expect(published?.lesson.id).toBe("g12-u12-speaking-board");
    expect(published?.support).toEqual([remote]);
    expect(published?.entries[0].version?.id).toBe(row.approved_version);
    expect(published?.narration).toEqual([script]);
    expect(fetchBoard).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({
      headers: { Authorization: "Bearer " + token }, redirect: "error",
    }));
    fetchBoard.mockResolvedValueOnce(Response.json({ unit: 12, skill: "speaking", clip: id, hash: "a".repeat(64), support: remote }));
    await expect(grade12PublishedBoard(12, "speaking")).resolves.toBeNull();
    fetchBoard.mockRejectedValueOnce(new Error("Studio unavailable"));
    await expect(grade12PublishedBoard(12, "speaking")).resolves.toBeNull();
    fetchBoard.mockClear();
    mock.catalog.mockReturnValue({ data: [{ ...row, approved: null }] });
    await expect(grade12PublishedBoard(12, "speaking")).resolves.toBeNull();
    expect(fetchBoard).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});

it("checks source authentication and refuses already-drafted or locally approved clips", async () => {
  const { academyWhiteboardPilotSource } = await import("./whiteboard-pilot-source.server");
  const token = "s".repeat(48);
  for (const [name, value] of Object.entries({
    OWL_WHITEBOARD_PILOT: "true", OWL_WHITEBOARD_PILOT_UNIT: "12",
    OWL_WHITEBOARD_PILOT_SECTION: "speaking", OWL_WHITEBOARD_PILOT_CLIP: id,
    OWL_WHITEBOARD_PILOT_HASH: narrationHash, OWL_WHITEBOARD_PILOT_SOURCE_TOKEN: token,
  })) vi.stubEnv(name, value);
  const url = "https://academy.example/api/whiteboard-pilot/source";
  const authorized = () => new Request(url, { headers: { Authorization: "Bearer " + token } });
  try {
    expect((await academyWhiteboardPilotSource(new Request(url))).status).toBe(401);
    expect(mock.catalog).not.toHaveBeenCalled();
    expect((await academyWhiteboardPilotSource(authorized())).status).toBe(409);
    const draftHash = createHash("sha256").update(JSON.stringify(["g12-generated-board-draft-v1", id, narrationHash])).digest("hex");
    mock.support.mockReturnValue({ data: [{ clip_id: id, narration_hash: draftHash, support }] });
    const drafted = await academyWhiteboardPilotSource(authorized());
    expect(drafted.status).toBe(409);
    expect(await drafted.json()).toMatchObject({ error: expect.stringContaining("a draft") });
    mock.support.mockReturnValue({ data: [] });
    mock.sourceClip.mockReturnValue({ data: { lesson_id: row.lesson_id, segment_id: "speech", segment_order: 1, script_hash: "b".repeat(64), script_version: "v1" } });
    const missing = await academyWhiteboardPilotSource(authorized());
    expect(missing.status).toBe(200);
    expect(await missing.json()).toMatchObject({ clip: id, narration: script, hash: narrationHash });
  } finally { vi.unstubAllEnvs(); }
});

it("offers the exact saved supplemental script for Unit 10 audio authorization", async () => {
  const draft="Exact saved supplemental revision.";
  const hash=createHash("sha256").update(draft).digest("hex");
  mock.catalog.mockReturnValue({data:[{...row,unit:10,section:"reading",script_draft:draft}]});
  const entries=await grade12BoardSection(10,"reading",true,false,new AbortController().signal);
  expect(entries).toMatchObject([{id,text:draft,narrationHash:hash,audioApproved:false,
    audioSource:{scriptHash:hash,importable:true}}]);
  expect(mock.write).not.toHaveBeenCalled();
});

it("keeps the previous published lesson available until an inserted clip has matching approved audio and support", async () => {
  const newId = "teaching-extra-inserted-test";
  const newText = "Additional grammar explanation.";
  const newHash = createHash("sha256").update(newText).digest("hex");
  const previous = await grade12PublishedBoard(12, "speaking");
  const inserted = {
    ...row, id: newId, segment_order: 1, authored_script: newText,
    approved_version: null, approved: null, latest: [],
  };
  const original = { ...row, segment_order: 2 };
  mock.catalog.mockReturnValue({ data: [inserted, original] });
  expect((await grade12PublishedBoard(12, "speaking"))?.lesson).toEqual(previous?.lesson);
  expect((await grade12BoardSection(12, "speaking", true)).map((clip) => clip.id)).toEqual([newId, id]);

  const approved = { ...inserted, approved_version: "new-audio", approved: {
    ...row.approved, id: "new-audio", clip_id: newId, script_text: newText,
  }};
  mock.catalog.mockReturnValue({ data: [approved, original] });
  expect((await grade12PublishedBoard(12, "speaking"))?.narration).toEqual([script]);
  mock.support.mockReturnValue({ data: [
    { clip_id: id, narration_hash: narrationHash, support },
    { clip_id: newId, narration_hash: newHash, support },
  ] });
  const published = await grade12PublishedBoard(12, "speaking");
  expect(published?.narration).toEqual([newText, script]);
  expect(published?.entries[1].version?.id).toBe(row.approved.id);
  expect(published?.lesson).not.toEqual(previous?.lesson);
});

it("selects the latest matching director visual revision without changing classroom progress identity", async () => {
  mock.catalog.mockReturnValue({data:[{...row,unit:1,section:"grammar"}]});
  const current=await grade12PublishedBoard(1,"grammar");
  expect(current).not.toBeNull();
  const older=[{title:"Old director",anchor:"",elements:[{id:"old",type:"text",cue:"",x:80,y:100,text:"Old director"}]}];
  const newer=[{title:"New director",anchor:"",elements:[{id:"new",type:"text",cue:"",x:80,y:100,text:"New director"}]}];
  const rec=(pages:unknown,approvedAt:string,audioVersion="current-audio")=>({kind:"intelligent-director-v1",mode:"whiteboard",sourceHash:narrationHash,targetHash:narrationHash,audioVersion,narration:script,pages,approvedAt});
  mock.support.mockReturnValue({data:[
    {clip_id:id,narration_hash:narrationHash,support},
    {clip_id:id,narration_hash:"old-record",support:rec(older,"2026-12-19T01:00:00Z")},
    {clip_id:id,narration_hash:"new-record",support:rec(newer,"2026-12-19T02:00:00Z")},
    {clip_id:id,narration_hash:"wrong-audio",support:rec(older,"2026-12-19T03:00:00Z","other-version")},
  ]});
  const board=await grade12PublishedBoard(1,"grammar");
  expect(board?.lesson.chalkPages?.[0]).toEqual(newer);
  expect(board?.lesson.directorApproved).toEqual([0]);
  expect(board?.lesson.version).toBe(current?.lesson.version);
  expect(board?.narration).toEqual(current?.narration);
  expect(board?.entries[0].version?.id).toBe("current-audio");
});

it("does not expose staged complete lessons until matching new audio is approved",async()=>{
  const newText="New approved spoken text.";
  const targetHash=createHash("sha256").update(newText).digest("hex");
  const pages=[{title:"New lesson",anchor:"",elements:[{id:"step",type:"text",cue:"",x:80,y:100,text:"New lesson"}]}];
  const record={kind:"intelligent-director-v1",mode:"complete",sourceHash:narrationHash,targetHash,audioVersion:"current-audio",narration:newText,pages,approvedAt:"2026-12-19T04:00:00Z"};
  mock.catalog.mockReturnValue({data:[{...row,unit:1,section:"grammar"}]});
  mock.support.mockReturnValue({data:[{clip_id:id,narration_hash:narrationHash,support},{clip_id:id,narration_hash:"staged-record",support:record}]});
  const current=await grade12PublishedBoard(1,"grammar");
  expect(current?.lesson.chalkPages).toBeUndefined();
  expect(current?.narration).toEqual([script]);
  mock.catalog.mockReturnValue({data:[{...row,unit:1,section:"grammar",approved_version:"new-audio",approved:{...row.approved,id:"new-audio",script_text:newText}}]});
  const next=await grade12PublishedBoard(1,"grammar");
  expect(next?.lesson.chalkPages?.[0]).toEqual(pages);
  expect(next?.narration).toEqual([newText]);
  expect(next?.lesson.version).not.toBe(current?.lesson.version);
});
