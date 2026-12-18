import { grade12ReadingSplitLesson } from "@/lib/classroom/grade12-reading-split";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TeachingSetup } from "./TeachingSetup";
import { getUnitLesson } from "@/lib/classroom/unit-course";
import { lessonClipCount, spokenStepAt } from "@/lib/classroom/types";
const auth = vi.hoisted(() => ({ admin: true }));
vi.mock("@/components/AuthGate", () => ({
  useAuth: () => ({
    ready: true,
    session: { user: { id: "admin" } },
    access: { is_admin: auth.admin },
  }),
}));
beforeEach(() => {
  auth.admin = true;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) =>
      Response.json(
        url.includes("scripts=1")
          ? { clips: [] }
          : init?.method === "POST"
            ? { ok: true }
            : {
                config: { database: true, serviceRole: true, speechProvider: true },
                missing: [],
                ready: [],
                published: false,
                live: false,
                contentHash: "a".repeat(64),
              },
      ),
    ),
  );
});
afterEach(() => vi.unstubAllGlobals());
it("shows Grade → Unit → Reading and requires explicit approval without bulk generation", async () => {
  render(<TeachingSetup />);
  expect(screen.getByRole("combobox", { name: "Grade" })).toHaveValue("10");
  expect(screen.getByRole("combobox", { name: "Unit" })).toHaveValue("1");
  expect(screen.getByRole("button", { name: "Grammar" })).toBeEnabled();
  const approve = screen.getByRole("button", { name: "Reading အတန်း ဖွင့်မယ်" });
  expect(approve).toBeDisabled();
  await waitFor(() =>
    expect(fetch).toHaveBeenCalledWith("/api/teaching-setup?grade=10&day=0", expect.anything()),
  );
  fireEvent.click(screen.getByRole("checkbox"));
  await waitFor(() => expect(approve).toBeEnabled());
  fireEvent.click(approve);
  await screen.findByRole("link", { name: /ကျောင်းသားလို အတန်းစမ်းမယ်/ });
  const requests = vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "POST");
  expect(requests).toHaveLength(1);
  expect(JSON.parse(requests[0][1]!.body as string)).toMatchObject({
    grade: 10,
    action: "approve_script",
    contentHash: "a".repeat(64),
  });
});
it("never loads admin setup for students", () => {
  auth.admin = false;
  render(<TeachingSetup />);
  expect(screen.getByRole("alert")).toHaveTextContent("Admin");
  expect(fetch).not.toHaveBeenCalled();
});

it("lets admins review classroom Grammar/Writing in either grade without generating audio", async () => {
  render(<TeachingSetup />);
  await waitFor(() =>
    expect(fetch).toHaveBeenCalledWith("/api/teaching-setup?grade=10&day=0", expect.anything()),
  );
  fireEvent.change(screen.getByRole("combobox", { name: "Grade" }), { target: { value: "11" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Unit" }), { target: { value: "7" } });
  fireEvent.click(screen.getByRole("button", { name: "Writing" }));
  expect(screen.getByRole("heading", { name: "Grade 11 · Unit 7 · Writing" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /ရှိပြီးသား textbook lesson/ })).toHaveAttribute(
    "href",
    "/grade-11/7/writing",
  );
  expect(screen.queryByRole("button", { name: "Reading အတန်း ဖွင့်မယ်" })).not.toBeInTheDocument();
  expect(screen.getByRole("checkbox")).not.toBeChecked();
  await waitFor(() =>
    expect(fetch).toHaveBeenCalledWith(
      "/api/classroom?grade=11&lessonId=g11-u7-writing",
      expect.anything(),
    ),
  );
  expect(vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
});

it("shows the spoken Grade 10 Grammar script in Teaching Setup", async () => {
  render(<TeachingSetup />);
  fireEvent.change(screen.getByRole("combobox", { name: "Unit" }), { target: { value: "2" } });
  fireEvent.click(screen.getByRole("button", { name: "Grammar" }));
  expect(screen.getByText(/\(Adjectival Phrase\) ဆိုတာ/)).toHaveTextContent(
    /ဝိသေသန ပြုပေးရန် ဖြစ်ပါတယ်။/,
  );
  await waitFor(() =>
    expect(fetch).toHaveBeenCalledWith(
      "/api/classroom?grade=10&lessonId=g10-u2-grammar",
      expect.anything(),
    ),
  );
  expect(vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
});

it("clears Reading approval acknowledgement when switching preparation sections", async () => {
  render(<TeachingSetup />);
  await waitFor(() =>
    expect(fetch).toHaveBeenCalledWith("/api/teaching-setup?grade=10&day=0", expect.anything()),
  );
  fireEvent.click(screen.getByRole("checkbox"));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Reading အတန်း ဖွင့်မယ်" })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Grammar" }));
  expect(screen.getByRole("checkbox")).not.toBeChecked();
  await screen.findByRole("button", { name: "ကျောင်းသားသင်ကြားမှု ဖွင့်မယ်" });
  fireEvent.click(screen.getByRole("button", { name: "Reading" }));
  await waitFor(() =>
    expect(
      vi.mocked(fetch).mock.calls.filter(([url]) => url === "/api/teaching-setup?grade=10&day=0"),
    ).toHaveLength(2),
  );
  expect(screen.getByRole("checkbox")).not.toBeChecked();
  expect(screen.getByRole("button", { name: "Reading အတန်း ဖွင့်မယ်" })).toBeDisabled();
  expect(vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
});

it("edits the correct split clip inside its existing teacher checking topic", async () => {
  const lesson = getUnitLesson(10, 3, "grammar")!;
  const split = Array.from({ length: lessonClipCount(lesson) }, (_, cursor) =>
    spokenStepAt(lesson, cursor),
  ).findIndex(
    ({ segmentIndex, parts, partIndex }) => segmentIndex === 0 && parts && partIndex === 1,
  );
  expect(split).toBeGreaterThan(0);
  const originalFetch = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementation(async (input, init) =>
    String(input).startsWith("/api/audio-manager?scripts=1")
      ? Response.json({
          clips: [
            { id: "other-clip", source: "classroom", order: split, text: "Other clip" },
            {
              id: "split-clip",
              source: "classroom",
              order: split + 1,
              text: "Previously saved narration",
              draft: true,
            },
          ],
        })
      : originalFetch(input, init),
  );
  render(<TeachingSetup />);
  fireEvent.change(screen.getByRole("combobox", { name: "Unit" }), { target: { value: "3" } });
  fireEvent.click(screen.getByRole("button", { name: "Grammar" }));
  expect(screen.queryByRole("heading", { name: "Audio narration script" })).not.toBeInTheDocument();
  const summary = screen.getByText(/Grammar · Subject and predicate/, { selector: "summary" });
  fireEvent.click(summary);
  const topic = within(summary.closest("details")!);
  const clipText = await topic.findByText("Previously saved narration");
  const clip = within(clipText.parentElement!);
  expect(clip.getByText(/Part 2\//)).toBeInTheDocument();
  fireEvent.click(clip.getByRole("button", { name: "Edit script" }));
  const editor = clip.getByRole("textbox", { name: /Part 2.*narration text/ });
  expect(editor).toHaveValue("Previously saved narration");
  const extended = "Revised split narration. ".repeat(180).trim();
  fireEvent.change(editor, { target: { value: "x".repeat(20_001) } });
  expect(clip.getByRole("button", { name: "Save script" })).toBeDisabled();
  fireEvent.change(editor, { target: { value: extended } });
  expect(clip.getByRole("button", { name: "Save script" })).toBeEnabled();
  fireEvent.click(clip.getByRole("button", { name: "Save script" }));
  await clip.findByText(extended);
  expect(clip.getByRole("status")).toHaveTextContent(/Audio Manager will use this draft/);
  const writes = vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "POST");
  expect(writes).toHaveLength(1);
  expect(writes[0][0]).toBe("/api/audio-manager");
  expect(JSON.parse(writes[0][1]!.body as string)).toEqual({
    action: "save-script",
    ids: ["split-clip"],
    script: extended,
    confirmed: true,
  });
});

it("offers all Grade 12 units and keeps the six Unit 1 review sections", async () => {
  const fetcher = vi.mocked(fetch);
  const original = fetcher.getMockImplementation()!;
  fetcher.mockImplementation(async (url, init) => {
    if (String(url).includes("lessonId=g12-u1-grammar"))
      return Response.json({
        published: false,
        contentHash: "a".repeat(64),
        canApprove: true,
        reviewNarration: [
          "Existing can recording",
          "Existing should recording",
          "Existing must recording",
        ],
      });
    if (String(url).includes("/api/teaching-script?")) {
      const skill = new URL(String(url), "https://example.test").searchParams.get("skill");
      const lesson = getUnitLesson(12, 1, skill as "reading")!;
      return Response.json({
        revision: null,
        reviewed: false,
        prepared: false,
        published: false,
        narration: Array.from(
          { length: lessonClipCount(lesson) },
          (_, i) => spokenStepAt(lesson, i).narration,
        ),
      });
    }
    return original(url, init);
  });
  render(<TeachingSetup />);
  fireEvent.change(screen.getByRole("combobox", { name: "Grade" }), { target: { value: "12" } });
  expect(
    within(screen.getByRole("combobox", { name: "Unit" })).getAllByRole("option"),
  ).toHaveLength(12);
  for (const skill of ["Vocabulary", "Listening", "Speaking", "Writing", "Reading"]) {
    fireEvent.click(screen.getByRole("button", { name: skill }));
    expect(screen.getByRole("heading", { name: skill + " teaching script" })).toBeVisible();
    await waitFor(
      () => expect(screen.getByRole("button", { name: "Generate Teaching Script" })).toBeEnabled(),
      { timeout: 3000 },
    );
    expect(screen.getByRole("button", { name: "Approve script" })).toBeDisabled();
  }
  fireEvent.click(screen.getByRole("button", { name: "Grammar" }));
  expect(screen.getByRole("button", { name: "ကျောင်းသားသင်ကြားမှု ဖွင့်မယ်" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Generate Teaching Script" })).toBeNull();
  expect(await screen.findByText("Existing Grammar Clip 1")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Edit script" })).toBeNull();
  expect(fetcher.mock.calls.every(([, init]) => !init?.method)).toBe(true);
});

it("saves complete generation as a draft, then requires separate approval, audio preparation and publication", async () => {
  const lesson = getUnitLesson(12, 1, "vocabulary")!;
  const count = lessonClipCount(lesson);
  const saved = { revision: "revision", reviewed: false, prepared: false, published: false };
  const actions: string[] = [];
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    if (String(url).includes("scripts=1")) return Response.json({ clips: [] });
    if (!init?.body)
      return Response.json({ ...saved, revision: null, narration: Array(count).fill("Original") });
    const body = JSON.parse(String(init.body));
    actions.push(body.action);
    if (body.action === "generate")
      return Response.json({
        clips: body.indexes.map((index: number) => ({
          index,
          text: "ဆရာ ပြောမယ့် စာသား။ " + index,
        })),
      });
    if (body.action === "save") {
      expect(body.clips).toHaveLength(count);
      return Response.json({
        ...saved,
        narration: body.clips.map(({ text }: { text: string }) => text),
      });
    }
    return Response.json({
      ...saved,
      narration: Array(count).fill("Approved"),
      reviewed: true,
      prepared: body.action !== "approve",
      published: body.action === "publish",
    });
  });
  render(<TeachingSetup />);
  fireEvent.change(screen.getByRole("combobox", { name: "Grade" }), { target: { value: "12" } });
  fireEvent.click(screen.getByRole("button", { name: "Vocabulary" }));
  const generate = await screen.findByRole("button", { name: "Generate Teaching Script" });
  await waitFor(() => expect(generate).toBeEnabled());
  fireEvent.click(generate);
  expect(await screen.findByText(/Draft saved for review/)).toBeVisible();
  expect(actions).toEqual(["generate", "generate", "generate", "save"]);
  expect(screen.queryByRole("button", { name: "Prepare Audio" })).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: /checked every clip/ }));
  fireEvent.click(screen.getByRole("button", { name: "Approve script" }));
  fireEvent.click(await screen.findByRole("button", { name: "Prepare Audio" }));
  expect(await screen.findByRole("link", { name: "Open Audio Manager" })).toHaveAttribute(
    "href",
    "/admin?panel=audio&teachingSkill=vocabulary",
  );
  fireEvent.click(screen.getByRole("button", { name: "Publish with approved audio" }));
  expect(await screen.findByText(/available in the classroom/)).toBeVisible();
  expect(actions.slice(-3)).toEqual(["approve", "prepare", "publish"]);
});

it("adds, removes and restores narration in a section with no classroom manifest", async () => {
  const supplemental = {
    id: "extra",
    order: 1,
    source: "supplemental",
    removed: false,
    text: "Teacher narration.",
  };
  let added = false;
  const fetcher = vi.mocked(fetch);
  const original = fetcher.getMockImplementation()!;
  fetcher.mockImplementation(async (url, init) => {
    if (String(url).includes("scripts=1"))
      return Response.json({ clips: added ? [supplemental] : [] });
    if (String(url) === "/api/audio-manager") {
      const body = JSON.parse(String(init?.body));
      if (body.action === "add-script") added = true;
      return Response.json({ ok: true, updated: body.ids });
    }
    return original(url, init);
  });
  render(<TeachingSetup />);
  fireEvent.change(screen.getByRole("combobox", { name: "Grade" }), { target: { value: "12" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Unit" }), { target: { value: "12" } });
  fireEvent.click(screen.getByRole("button", { name: "Listening" }));
  expect(screen.queryByText("Narration clip controls")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Add clip" }));
  fireEvent.change(screen.getByRole("textbox", { name: "New clip narration" }), {
    target: { value: "Teacher narration." },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save clip" }));
  fireEvent.click(await screen.findByText("Teaching clips"));
  fireEvent.click(screen.getByRole("button", { name: "Remove clips" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Select Added clip 1" }));
  fireEvent.click(screen.getByRole("button", { name: "Remove selected (1)" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm removal" }));
  fireEvent.click(await screen.findByRole("button", { name: "Show removed clips" }));
  fireEvent.click(await screen.findByText("Teaching clips", { selector: "summary" }));
  fireEvent.click(await screen.findByRole("button", { name: "Restore clip" }));
  await screen.findByText("Clip restored.");
  const lesson = { grade: 12, unit: 12, section: "listening" };
  expect(
    fetcher.mock.calls
      .filter(([url]) => url === "/api/audio-manager")
      .map(([, init]) => JSON.parse(String(init?.body))),
  ).toEqual([
    { action: "add-script", confirmed: true, lesson, script: "Teacher narration." },
    { action: "remove-script", confirmed: true, lesson, ids: ["extra"] },
    { action: "restore-script", confirmed: true, lesson, ids: ["extra"] },
  ]);
});

it("adds to an existing Vocabulary title and preserves a child deselected before removal", async () => {
  const lesson = getUnitLesson(12, 1, "vocabulary")!;
  const clipRows = Array.from({ length: lessonClipCount(lesson) }, (_, i) => ({
    id: "clip-" + (i + 1),
    order: i + 1,
    source: "classroom",
    lessonId: lesson.id,
    text: "Catalog script",
  }));
  const first = lesson.segments[0];
  const second = lesson.segments[1];
  const title1 = "1. " + first.english;
  const title2 = "2. " + second.english;
  const fetcher = vi.mocked(fetch);
  const original = fetcher.getMockImplementation()!;
  const removedIds = new Set<string>();
  let added = false;
  fetcher.mockImplementation(async (url, init) => {
    if (String(url).includes("scripts=1"))
      return Response.json({
        clips: [
          ...clipRows.map((clip) => ({ ...clip, removed: removedIds.has(clip.id) })),
          ...(added
            ? [
                {
                  id: "new-clip",
                  order: 1,
                  source: "supplemental",
                  parent: lesson.id + ":" + first.id,
                  text: "A new narration.",
                },
              ]
            : []),
        ],
      });
    if (String(url).includes("/api/teaching-script?"))
      return Response.json({
        revision: "revision",
        narration: clipRows.map(() => "Draft script"),
        reviewed: false,
        prepared: false,
        published: false,
      });
    if (url === "/api/audio-manager") {
      const body = JSON.parse(String(init?.body));
      if (body.action === "add-script") added = true;
      else for (const id of body.ids) removedIds.add(id);
      return Response.json({ ok: true, updated: body.ids });
    }
    return original(url, init);
  });
  render(<TeachingSetup />);
  fireEvent.change(screen.getByRole("combobox", { name: "Grade" }), { target: { value: "12" } });
  fireEvent.click(screen.getByRole("button", { name: "Vocabulary" }));
  const review = within(await screen.findByRole("region", { name: "Teaching script review" }));
  const toolbar = (await review.findByRole("button", { name: "Regenerate section script" }))
    .parentElement!;
  expect(within(toolbar).getByRole("button", { name: "Add clip" })).toBeVisible();
  expect(within(toolbar).getByRole("button", { name: "Remove clips" })).toBeVisible();
  expect(screen.queryByText("Narration clip controls")).toBeNull();
  fireEvent.click(review.getByRole("button", { name: "Add clip" }));
  fireEvent.change(review.getByRole("combobox", { name: "Title" }), {
    target: { value: lesson.id + ":" + first.id },
  });
  fireEvent.change(review.getByRole("textbox", { name: "New clip narration" }), {
    target: { value: "A new narration." },
  });
  fireEvent.click(review.getByRole("button", { name: "Save clip" }));
  const firstDetails = review
    .getByText(title1, { exact: true, selector: "summary" })
    .closest("details")!;
  const secondDetails = review
    .getByText(title2, { exact: true, selector: "summary" })
    .closest("details")!;
  fireEvent.click(firstDetails.querySelector("summary")!);
  expect(await within(firstDetails).findByText("A new narration.")).toBeVisible();
  fireEvent.click(secondDetails.querySelector("summary")!);
  fireEvent.click(review.getByRole("button", { name: "Remove clips" }));
  fireEvent.click(review.getByRole("checkbox", { name: "Select title " + title1 }));
  const firstChildren = within(firstDetails).getAllByRole("checkbox");
  fireEvent.click(review.getByRole("button", { name: /^Remove selected/ }));
  expect(review.getByRole("button", { name: "Confirm removal" })).toBeVisible();
  fireEvent.click(firstChildren[1]);
  expect(review.queryByRole("button", { name: "Confirm removal" })).toBeNull();
  const secondFirst = within(secondDetails).getAllByRole("checkbox")[0];
  fireEvent.click(secondFirst);
  expect(review.getByRole("checkbox", { name: "Select title " + title2 })).toHaveProperty(
    "indeterminate",
    true,
  );
  fireEvent.click(review.getByRole("button", { name: /^Remove selected/ }));
  expect(review.getByText(/Remove 0 whole titles and /)).toBeVisible();
  fireEvent.click(review.getByRole("button", { name: "Confirm removal" }));
  await review.findByText(/clips removed/);
  expect(review.getByText(title1, { selector: "summary", exact: true })).toBeVisible();
  expect(within(firstDetails).getByText("Translation · Clip 2")).toBeVisible();
  const [add, remove] = fetcher.mock.calls
    .filter(([url]) => url === "/api/audio-manager")
    .map(([, init]) => JSON.parse(String(init?.body)));
  expect(add.parent).toEqual({ lessonId: lesson.id, segmentId: first.id });
  const expected = clipRows
    .filter((_, i) => spokenStepAt(lesson, i).segmentIndex === 0)
    .map(({ id }) => id);
  const secondId = clipRows.find((_, i) => spokenStepAt(lesson, i).segmentIndex === 1)?.id;
  expect(remove.ids).toEqual([...expected.filter((_, index) => index !== 1), "new-clip", secondId]);
});

it("loads and saves the 24 Reading clips as a draft without requesting audio or generated text", async () => {
  const narration = grade12ReadingSplitLesson.authoredNarration!;
  const oldRevision = "5096d5bf-5a14-4332-8613-16487e63e788";
  const calls: unknown[] = [];
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    if (String(url).includes("scripts=1")) {
      expect(String(url)).toContain("layout=split");
      return Response.json({ clips: [] });
    }
    if (init?.body) calls.push(JSON.parse(String(init.body)));
    return Response.json({
      narration,
      revision: init?.body ? "new-split-revision" : oldRevision,
      awaitingSplitSave: !init?.body,
      reviewed: false,
      prepared: false,
      published: false,
    });
  });
  render(<TeachingSetup />);
  fireEvent.change(screen.getByRole("combobox", { name: "Grade" }), { target: { value: "12" } });
  const save = await screen.findByRole("button", { name: "Save split scripts as draft" });
  await waitFor(() => expect(save).toBeEnabled());
  expect(screen.getByText("24. Reading exercise", { selector: "summary" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Approve script" })).toBeDisabled();
  fireEvent.click(save);
  await waitFor(() => expect(calls).toEqual([{
    action: "save", revision: oldRevision, clips: narration.map((text, index) => ({ index, text })),
  }]));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Save split scripts as draft" })).toBeNull());
  expect(screen.queryByRole("button", { name: "Prepare Audio" })).toBeNull();
});

it("marks several cursor splits and refreshes whiteboard clip numbering in one save", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  const first = "First sentence။\r\n";
  const second = "Second sentence။\n";
  const third = "Third sentence။";
  let rows = [
    { id: "teaching-extra-first", text: first + second + third },
    { id: "teaching-extra-next", text: "Next clip။" },
  ];
  const splits: unknown[] = [];
  try {
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (String(url).includes("scripts=1")) {
        return Response.json({
          clips: rows.map((row, index) => ({
            ...row, source: "supplemental", lessonId: "g12-u2-reading-supplemental",
            lessonTitle: "Supplemental narration",
            order: index + 1, displayOrder: index + 1, editable: true,
          })),
        });
      }
      if (String(url).includes("mode=board-support")) {
        return Response.json({
          clips: rows.map((row, index) => ({
            ...row, order: index + 1, narrationHash: row.text, support: null,
            audioApproved: false, registered: true,
          })),
        });
      }
      if (init?.method === "POST") {
        splits.push(JSON.parse(String(init.body)));
        rows = [
          { ...rows[0], text: first },
          { id: "teaching-extra-second", text: second },
          { id: "teaching-extra-third", text: third },
          rows[1],
        ];
        return Response.json({ ok: true, id: rows[1].id });
      }
      return Response.json({});
    });
    render(<TeachingSetup />);
    fireEvent.change(screen.getByRole("combobox", { name: "Grade" }), { target: { value: "12" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Unit" }), { target: { value: "2" } });
    const supplemental = (await screen.findByText("Supplemental narration", { selector: "summary" }))
      .closest("details")!;
    supplemental.open = true;
    const review = screen.getByText("Review whiteboard support", { selector: "summary" })
      .closest("details")!;
    review.open = true;
    fireEvent(review, new Event("toggle"));
    await screen.findByText(/Clip 2 · Support needed · Audio pending/, { selector: "summary" });

    fireEvent.click(await screen.findByRole("button", { name: "Split Added clip 1" }));
    const source = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Split point for Added clip 1" });
    const markAt = (offset: number) => {
      source.focus();
      source.setSelectionRange(offset, offset);
      fireEvent.click(screen.getByRole("button", { name: "Mark split" }));
    };
    const firstEnd = first.length - 1;
    markAt(firstEnd + second.length);
    markAt(firstEnd + "Second ".length);
    markAt(firstEnd);
    fireEvent.click(screen.getByRole("button", { name: "Remove split before part 3" }));
    expect(within(screen.getByRole("list", { name: "Resulting clips" }))
      .getAllByRole("listitem")).toHaveLength(3);

    expect(splits).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Split into 3 clips" }));

    expect(await screen.findByText(/Clip 4 · Support needed · Audio pending/, { selector: "summary" }))
      .toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Split Added clip 4" })).toBeEnabled();
    expect(splits).toEqual([{
      action: "split-script", ids: ["teaching-extra-first"], split: [first, second, third], confirmed: true,
    }]);
  } finally {
    confirm.mockRestore();
  }
});

it("inserts narration between approved supplemental clips without editing or splitting them", async () => {
  let rows = [
    { id: "teaching-extra-first", text: "First approved narration." },
    { id: "teaching-extra-next", text: "Second approved narration." },
  ];
  const writes: unknown[] = [];
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    if (String(url).includes("scripts=1")) {
      return Response.json({
        clips: rows.map((row, index) => ({
          ...row, source: "supplemental", lessonId: "g12-u2-reading-supplemental",
          lessonTitle: "Supplemental narration", order: index + 1, displayOrder: index + 1,
          editable: true, draft: false,
        })),
      });
    }
    if (String(url).includes("mode=board-support")) {
      return Response.json({ clips: rows.map((row, index) => ({
        ...row, order: index + 1, narrationHash: row.text, support: null,
        audioApproved: row.id !== "teaching-extra-inserted", registered: true,
      })) });
    }
    if (init?.method === "POST") {
      writes.push(JSON.parse(String(init.body)));
      rows = [rows[0], { id: "teaching-extra-inserted", text: "New grammar explanation." }, rows[1]];
      return Response.json({ ok: true, id: rows[1].id });
    }
    return Response.json({});
  });
  render(<TeachingSetup />);
  fireEvent.change(screen.getByRole("combobox", { name: "Grade" }), { target: { value: "12" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Unit" }), { target: { value: "2" } });
  const supplemental = (await screen.findByText("Supplemental narration", { selector: "summary" })).closest("details")!;
  supplemental.open = true;
  const review = screen.getByText("Review whiteboard support", { selector: "summary" }).closest("details")!;
  review.open = true;
  fireEvent(review, new Event("toggle"));
  fireEvent.click(await screen.findByRole("button", { name: "Insert clip after Added clip 1" }));
  fireEvent.change(screen.getByRole("textbox", { name: "New narration after Added clip 1" }), { target: { value: "New grammar explanation." } });
  expect(writes).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Insert clip" }));
  expect(await screen.findByText("Clip inserted.", { exact: false })).toBeInTheDocument();
  expect((supplemental.textContent ?? "").indexOf("First approved narration.")).toBeLessThan((supplemental.textContent ?? "").indexOf("New grammar explanation."));
  expect((supplemental.textContent ?? "").indexOf("New grammar explanation.")).toBeLessThan((supplemental.textContent ?? "").indexOf("Second approved narration."));
  expect(await screen.findByText(/Clip 3 · Support needed · Audio approved/, { selector: "summary" })).toBeInTheDocument();
  expect(writes).toEqual([{
    action: "insert-script", lesson: { grade: 12, unit: 2, section: "reading" },
    ids: ["teaching-extra-first"], side: "after", script: "New grammar explanation.", confirmed: true,
  }]);
});
