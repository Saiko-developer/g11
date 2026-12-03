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
    vi.fn(async (_url: string, init?: RequestInit) =>
      Response.json(
        init?.method === "POST"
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
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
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
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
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
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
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
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("checkbox"));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Reading အတန်း ဖွင့်မယ်" })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Grammar" }));
  expect(screen.getByRole("checkbox")).not.toBeChecked();
  await screen.findByRole("button", { name: "ကျောင်းသားသင်ကြားမှု ဖွင့်မယ်" });
  fireEvent.click(screen.getByRole("button", { name: "Reading" }));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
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
    expect(await screen.findByRole("button", { name: "Generate Teaching Script" })).toBeEnabled();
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
  vi.mocked(fetch).mockImplementation(async (_url, init) => {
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
  fireEvent.click(await screen.findByRole("button", { name: "Generate Teaching Script" }));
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
  const supplemental = { id: "extra", order: 1, source: "supplemental", removed: false, text: "Teacher narration." };
  let added = false;
  const fetcher = vi.mocked(fetch);
  const original = fetcher.getMockImplementation()!;
  fetcher.mockImplementation(async (url, init) => {
    if (String(url).includes("scripts=1"))
      return Response.json({ clips: added ? [supplemental] : [] });
    if (String(url) === "/api/audio-manager") {
      if (JSON.parse(String(init?.body)).action === "add-script") added = true;
      return Response.json({ ok: true });
    }
    return original(url, init);
  });
  render(<TeachingSetup />);
  fireEvent.change(screen.getByRole("combobox", { name: "Grade" }), { target: { value: "12" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Unit" }), { target: { value: "12" } });
  fireEvent.click(screen.getByRole("button", { name: "Listening" }));
  fireEvent.click(screen.getByText("Narration clip controls"));
  await screen.findByText("This section has no narration clips yet.");
  fireEvent.click(screen.getByRole("button", { name: "Add clip" }));
  fireEvent.change(screen.getByRole("textbox", { name: "New clip narration" }), { target: { value: "Teacher narration." } });
  fireEvent.click(screen.getByRole("button", { name: "Save new clip" }));
  fireEvent.click(await screen.findByRole("button", { name: "Delete clip" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));
  fireEvent.click(await screen.findByRole("button", { name: "Restore clip" }));
  await screen.findByRole("button", { name: "Delete clip" });
  expect(fetcher.mock.calls.filter(([url]) => url === "/api/audio-manager").map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
    { action: "add-script", confirmed: true, lesson: { grade: 12, unit: 12, section: "listening" }, script: "Teacher narration." },
    { action: "remove-script", confirmed: true, ids: ["extra"] },
    { action: "restore-script", confirmed: true, ids: ["extra"] },
  ]);
});
