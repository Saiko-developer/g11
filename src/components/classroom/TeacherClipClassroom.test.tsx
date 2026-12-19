import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ReadingWhiteboard } from "./ReadingWhiteboard";
import { TeacherClipClassroom } from "./TeacherClipClassroom";
import { buildGrade12BoardLesson } from "@/lib/classroom/grade12-board-lesson";
import { emptyProgress } from "@/lib/classroom/types";

vi.mock("@/components/AuthGate", () => ({
  useAuth: () => ({ account: { id: "student" } }),
}));
vi.mock("@/components/SayaOwlAvatar", () => ({ SayaOwlAvatar: () => null }));
const popup = vi.hoisted(() => vi.fn());
vi.mock("@/components/SayaOwlHome", () => ({
  ClassroomSayaOwl: ({request, onClose}: {request: unknown; onClose: () => void}) => {
    popup(request);
    return <button onClick={onClose}>End conversation</button>;
  },
}));

const originalAnimate = Object.getOwnPropertyDescriptor(Element.prototype, "animate");

afterEach(() => {
  if (originalAnimate) Object.defineProperty(Element.prototype, "animate", originalAnimate);
  else Reflect.deleteProperty(Element.prototype, "animate");
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([[1, false], [1, true], [12, false]])("updates the Unit %i board during playback with reduced motion %s", async (unit, reducedMotion) => {
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: reducedMotion })));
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
  const lesson = buildGrade12BoardLesson(unit, "reading", "Reading", "a".repeat(64), entries);
  lesson.chalkPages = Object.fromEntries(entries.map((entry,i)=>[i,[{title:"Drawing",anchor:"",elements:[{type:"text" as const,id:"narration",cue:"",x:80,y:150,text:entry.text},{type:"arrow" as const,id:"arrow",cue:"",x1:100,y1:200,x2:400,y2:200}]}]]));
  const audio: FakeAudio[] = [];
  let startSecondClip!: () => void;
  const secondClipPlaying = new Promise<void>((resolve) => { startSecondClip = resolve; });
  class FakeAudio {
    onended: (() => void) | null = null;
    src = "";
    currentTime = 0;
    ended = false;
    play = vi.fn().mockResolvedValue(undefined);
    pause = vi.fn();
    constructor() {
      if (unit === 1 && audio.length === 1) this.play.mockReturnValue(secondClipPlaying);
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
  const { container } = render(<TeacherClipClassroom unit={unit} autoStart />);
  expect(await screen.findByText("Oral narration 0")).toBeVisible();
  const animate = vi.fn(() => ({ cancel: vi.fn() }));
  const board = screen.getByLabelText("Classroom whiteboard");
  Object.defineProperty(Element.prototype, "animate", { configurable: true, value: animate });
  expect(animate).not.toHaveBeenCalled();
  expect(screen.queryByText("Oral narration 1")).toBeNull();
  expect(container.querySelector("svg[data-board-summary]")).toBeInTheDocument();
  await waitFor(() => expect(audio[0]?.play).toHaveBeenCalled());
  act(() => audio[0].onended?.());
  await waitFor(() => expect(audio[1]?.play).toHaveBeenCalled());
  if (unit === 1) {
    expect(screen.getByText("Oral narration 0")).toBeVisible();
    expect(screen.queryByText("Oral narration 1")).toBeNull();
    expect(animate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(screen.getByText("Oral narration 0")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "သင်ကြားမှု ဆက်မယ်" }));
    expect(audio[1].play).toHaveBeenCalledTimes(2);
    await act(async () => startSecondClip());
    expect(audio[1].pause).toHaveBeenCalledTimes(1);
  }
  expect(await screen.findByText("Oral narration 1")).toBeVisible();
  expect(container.querySelector("svg[data-board-summary]")).toBeInTheDocument();
  await waitFor(() => expect(audio[1]?.play).toHaveBeenCalled());
  expect(actions).toHaveBeenCalledWith(
    expect.objectContaining({
      action: "save",
      lessonId: lesson.id,
      boardVersion: lesson.version,
      completed: [0],
    }),
  );

  if (unit === 1 && !reducedMotion) {
    expect(animate).toHaveBeenNthCalledWith(
      1, [{ opacity: 1 }, { opacity: 0 }], expect.objectContaining({ duration: 160 }),
    );
    expect(animate).toHaveBeenNthCalledWith(
      2, [{ opacity: 0 }, { opacity: 1 }], expect.objectContaining({ duration: 240 }),
    );
    expect(animate.mock.contexts).not.toContain(board);
    expect(screen.getByLabelText("Classroom whiteboard")).toHaveTextContent("Oral narration 1");
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(animate).toHaveBeenCalledTimes(4);
    expect(animate).toHaveBeenLastCalledWith(
      [{ opacity: 0 }, { opacity: 1 }], expect.objectContaining({ duration: 240 }),
    );
  } else {
    expect(animate).not.toHaveBeenCalled();
  }

  fireEvent.click(screen.getByRole("button", { name: "Grammar" }));
  expect(
    await screen.findByText(/ဘုတ်မှတ်စုနဲ့ သင်ကြားအသံကို ဆရာ စစ်ဆေးပြင်ဆင်နေဆဲ/),
  ).toBeVisible();
  expect(screen.queryByLabelText("Classroom whiteboard")).toBeNull();
});

it("keeps two sentences together until the playhead crosses the teacher's cue", async () => {
  const { default: sheets } = await import("@/data/classroom/grade12-unit1-reading-board-notes.json");
  const [first, second] = sheets;
  const lesson = buildGrade12BoardLesson(1, "reading", "Good Manners", "b".repeat(64),
    [first, second].map((sheet, index) => ({
      id: String(index), text: "Fixture narration",
      support: { title: sheet.cues[0].title, notes: ["Reviewed fallback"], focus: [], formulas: [] },
    })));
  lesson.readingBoards = Object.fromEntries([first, second].map((sheet, index) => [
    index, sheet.cues.map((cue, order) => ({ ...cue, startSeconds: order * 4 })),
  ]));
  const players: FixtureAudio[] = [];
  class FixtureAudio {
    currentTime = 0;
    ended = false;
    onended?: () => void;
    ontimeupdate?: () => void;
    onseeked?: () => void;
    play = vi.fn(async () => {});
    pause = vi.fn();
    constructor() { players.push(this); }
  }
  vi.stubGlobal("Audio", FixtureAudio);
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = () => "blob:fixture";
    static revokeObjectURL = () => {};
  });
  const saves: { completed: number[] }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    if (!init?.body) return Response.json({ lesson, published: true, progress: emptyProgress() });
    const body = JSON.parse(String(init.body));
    if (body.action === "audio") return new Response("fixture");
    if (body.action === "save") saves.push(body);
    return Response.json({ ok: true, revision: saves.length });
  });
  render(<TeacherClipClassroom unit={1} autoStart />);
  await waitFor(() => expect(players[0]?.play).toHaveBeenCalled());
  act(() => { players[0].currentTime = 8.5; players[0].ontimeupdate?.(); });
  const board = screen.getByLabelText("Classroom whiteboard");
  expect(screen.getByLabelText("Classroom whiteboard")).toHaveTextContent("behaves in society");
  expect(saves).toHaveLength(0);
  act(() => { players[0].ended = true; players[0].onended?.(); });
  await waitFor(() => expect(players[1]?.play).toHaveBeenCalled());
  expect(screen.getByLabelText("Classroom whiteboard")).toHaveTextContent("behaves in society");
  act(() => { players[1].currentTime = 3.999; players[1].ontimeupdate?.(); });
  expect(screen.getByLabelText("Classroom whiteboard")).toHaveTextContent("behaves in society");
  act(() => { players[1].currentTime = 4; players[1].ontimeupdate?.(); });
  expect(screen.getByLabelText("Classroom whiteboard")).toHaveTextContent("Thus, manners can be good or bad");
  fireEvent.click(screen.getByRole("button", { name: "Pause" }));
  act(() => { players[1].currentTime = 1; players[1].onseeked?.(); });
  expect(screen.getByLabelText("Classroom whiteboard")).toHaveTextContent("behaves in society");
  fireEvent.click(screen.getByRole("button", { name: "သင်ကြားမှု ဆက်မယ်" }));
  await waitFor(() => expect(players[1].play).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByRole("button", { name: "Repeat" }));
  await waitFor(() => expect(players[2]?.play).toHaveBeenCalled());
  expect(screen.getByLabelText("Classroom whiteboard")).toHaveTextContent("behaves in society");
  expect(saves.every(({ completed }) => completed.join() === "0")).toBe(true);
});

it("renders the highlighted English sentence and Burmese translation together", () => {
  const support = {
    title: "Happiness",
    currentSentence: { english: "Happiness is difficult to measure.", burmese: "ပျော်ရွှင်မှုကို တိုင်းတာရခက်ပါတယ်။" },
    notes: ["Meaning"],
    focus: ["difficult to measure"],
    formulas: [],
  };
  const lesson = buildGrade12BoardLesson(2, "reading", "Reading", "version", [
    { id: "clip-6", text: "Narration", support },
  ]);
  const { container } = render(<ReadingWhiteboard
    lesson={lesson} cursor={0} completed={0} total={1} transcript="" support={support}
  />);
  expect(screen.getByRole("heading", { name: "Current sentence" })).toBeVisible();
  expect(container.querySelector('p[lang="en"]')).toHaveTextContent(support.currentSentence.english);
  expect(container.querySelector('p[lang="en"] mark')).toHaveTextContent("difficult to measure");
  expect(container.querySelector('p[lang="my"]')).toHaveTextContent(support.currentSentence.burmese);
});


it("connects Grade 12 Unit 4 Ask Saya Owl to the existing popup with the exact active board and narration", async () => {
  popup.mockClear();
  const support = [{title:"Anxiety as Fear", example:"Anxiety is a feeling of fear.", notes:["Actual teaching point"], focus:["fear"], formulas:[]}];
  const text = "Anxiety is a feeling of fear. Actual approved Burmese narration.";
  const lesson = buildGrade12BoardLesson(4, "reading", "Emotions", "a".repeat(64), [{id:"clip", text, support:support[0]}]);
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({
    lesson, support, published: true, progress: emptyProgress(), narration: [text],
  }));
  render(<TeacherClipClassroom unit={4} autoStart={false} />);
  expect(await screen.findByRole("region", {name:"Classroom whiteboard"})).toHaveTextContent("Anxiety is a feeling of fear.");
  const ask = screen.getByRole("button", {name:"Ask Saya Owl"});
  await waitFor(() => expect(ask).toBeEnabled());
  fireEvent.click(ask);
  expect(popup).toHaveBeenCalledWith(expect.objectContaining({
    classroom:true, grade:12,
    lesson:expect.stringContaining(text),
    section:expect.stringContaining("Anxiety is a feeling of fear."),
  }));
  const request = popup.mock.lastCall![0];
  expect(request.section).toContain("Actual approved Burmese narration.");
  expect(request.section).not.toContain("Actual teaching point");
  expect(request.section).not.toContain("Sentence 1");
  expect(screen.queryByLabelText("unit-teacher-question")).not.toBeInTheDocument();
  expect(ask).toBeDisabled();
  fireEvent.click(screen.getByRole("button", {name:"End conversation"}));
  expect(ask).toBeEnabled();
});
