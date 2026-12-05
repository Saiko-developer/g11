import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TeacherClipClassroom } from "./TeacherClipClassroom";
import { buildGrade12BoardLesson } from "@/lib/classroom/grade12-board-lesson";
import { emptyProgress } from "@/lib/classroom/types";

vi.mock("@/components/AuthGate", () => ({
  useAuth: () => ({ session: { user: { id: "student" } } }),
}));
vi.mock("@/components/SayaOwlAvatar", () => ({ SayaOwlAvatar: () => null }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("advances the shared whiteboard on audio end and hides an unfinished section", async () => {
  const support = [
    {
      title: "First topic",
      example: "This is the first sentence.",
      notes: ["First brief note"],
      focus: ["the first"],
      formulas: [],
    },
    {
      title: "Second topic",
      example: "This is the second sentence.",
      notes: ["Second brief note"],
      focus: ["the second"],
      formulas: [],
    },
  ];
  const entries = support.map((cue, index) => ({
    id: `clip-${index}`,
    text: `Oral narration ${index}`,
    support: cue,
  }));
  const lesson = buildGrade12BoardLesson(12, "reading", "Reading", "a".repeat(64), entries);
  const audio: FakeAudio[] = [];
  class FakeAudio {
    onended: (() => void) | null = null;
    src = "";
    currentTime = 0;
    ended = false;
    play = vi.fn().mockResolvedValue(undefined);
    pause = vi.fn();
    constructor() {
      audio.push(this);
    }
  }
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = () => "blob:approved";
      static revokeObjectURL = () => {};
    },
  );
  const actions = vi.fn();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    if (options?.method === "POST") {
      const body = JSON.parse(String(options.body));
      actions(body);
      if (body.action === "audio")
        return new Response("approved", { headers: { "Content-Type": "audio/mpeg" } });
      if (body.action === "save") return Response.json({ ok: true, revision: 1 });
      return Response.json({ ok: true });
    }
    if (String(url).includes("grammar-board")) return Response.json({ published: false });
    return Response.json({
      lesson,
      support,
      published: true,
      progress: emptyProgress(),
      narration: entries.map((entry) => entry.text),
    });
  });
  const { container } = render(<TeacherClipClassroom unit={12} autoStart />);
  expect(await screen.findByText("First brief note")).toBeVisible();
  expect(screen.queryByText("Second brief note")).toBeNull();
  expect(container.querySelector('p[lang="en"]')).toHaveTextContent("This is the first sentence.");
  expect(container.querySelector('p[lang="en"] mark')).toHaveTextContent("the first");
  expect(screen.getByRole("heading", { name: "အဓိကအချက်" })).toBeVisible();
  await waitFor(() => expect(audio[0]?.play).toHaveBeenCalled());
  act(() => audio[0].onended?.());
  expect(await screen.findByText("Second brief note")).toBeVisible();
  expect(container.querySelector('p[lang="en"]')).toHaveTextContent("This is the second sentence.");
  expect(container.querySelector('p[lang="en"] mark')).toHaveTextContent("the second");
  expect(screen.getByRole("heading", { name: "အဓိကအချက်" })).toBeVisible();
  await waitFor(() => expect(audio[1]?.play).toHaveBeenCalled());
  expect(actions).toHaveBeenCalledWith(
    expect.objectContaining({
      action: "save",
      lessonId: lesson.id,
      boardVersion: lesson.version,
      completed: [0],
    }),
  );

  fireEvent.click(screen.getByRole("button", { name: "Grammar" }));
  expect(
    await screen.findByText(/ဘုတ်မှတ်စုနဲ့ သင်ကြားအသံကို ဆရာ စစ်ဆေးပြင်ဆင်နေဆဲ/),
  ).toBeVisible();
  expect(screen.queryByLabelText("Classroom whiteboard")).toBeNull();
});
