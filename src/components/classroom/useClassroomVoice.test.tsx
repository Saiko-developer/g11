import { renderHook, act } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { classroomScreenText, classroomVoiceContext, useClassroomVoice } from "./useClassroomVoice";
import { buildGrade12BoardLesson } from "@/lib/classroom/grade12-board-lesson";
import type { useClassroom } from "./useClassroom";
import { classroomLiveContextPrompt } from "@/lib/popup-live-prompt.server";

const lesson = buildGrade12BoardLesson(4, "reading", "Emotions", "v", [
  { id: "first", text: "First narration", support: {title:"First", notes:["First point"], focus:[], formulas:[]} },
  { id: "second", text: "Second narration", support: {title:"Second", notes:["Second point"], focus:[], formulas:[]} },
]);
it("sends only the current board rather than previous clip or hidden transcript", () => {
  const root = document.createElement("div");
  root.innerHTML = '<div data-saya-classroom-board><p>Actual sentence</p><p>မြန်မာဘာသာပြန်</p><span data-board-chrome>25 / 123</span><details><summary>Transcript</summary><p>Closed transcript</p></details><div inert>Old step</div></div><div aria-hidden="true">Previous clip</div>';
  const screen = classroomScreenText(root);
  expect(screen).toBe("Actual sentence\nမြန်မာဘာသာပြန်");
  const request = classroomVoiceContext(lesson, "Actual approved narration", screen);
  expect(request).toMatchObject({classroom:true, grade:12, lesson: expect.stringContaining("Unit 4"), section: expect.stringContaining("Actual sentence")});
  expect(request.lesson).toContain("Actual approved narration");
  expect(classroomLiveContextPrompt(request.section)).toContain("Actual sentence");
  expect(classroomLiveContextPrompt(request.section)).toContain("natural Burmese, English");
});
it.each([true, false])("pauses and resumes only when playing before asking: %s", (playing) => {
  const pause = vi.fn(), resume = vi.fn(), pauseOtherAudio = vi.fn();
  const engine = {published:true, playing, loading:false, pause, resume} as unknown as ReturnType<typeof useClassroom>;
  const {result} = renderHook(() => useClassroomVoice(lesson, engine, "Second narration", {pauseOtherAudio}));
  act(() => result.current.open());
  expect(result.current.request?.lesson).toContain("Second narration");
  expect(pause).toHaveBeenCalledOnce();
  expect(pauseOtherAudio).toHaveBeenCalledOnce();
  act(() => result.current.open());
  expect(pause).toHaveBeenCalledOnce();
  act(() => result.current.close());
  expect(result.current.request).toBeNull();
  expect(resume).toHaveBeenCalledTimes(playing ? 1 : 0);
});

it("adds the selected visual point to the bilingual classroom context and preserves resume behavior", () => {
  const pause = vi.fn(), resume = vi.fn();
  const engine = { published:true, playing:true, loading:false, pause, resume } as unknown as ReturnType<typeof useClassroom>;
  const { result } = renderHook(() => useClassroomVoice(lesson, engine, "Approved narration"));
  act(() => result.current.openAbout("a musician"));
  expect(result.current.request?.section).toContain("Student selected this visible teaching point");
  expect(result.current.request?.section).toContain("a musician");
  expect(pause).toHaveBeenCalledOnce();
  act(() => result.current.close());
  expect(resume).toHaveBeenCalledOnce();
  act(() => result.current.open());
  expect(result.current.request?.section).not.toContain("Student selected this visible teaching point");
});

it("includes the actual paused clip and time without claiming future narration was played",()=>{
  const request=classroomVoiceContext(lesson,"Second narration","Visible phrase",{cursor:1,elapsed:42.8});
  expect(request.section).toContain("Clip 2 · paused at 42 seconds");
  expect(request.section).toContain("Do not assume later narration has played");
  expect(classroomLiveContextPrompt(request.section)).toContain("For Reading");
});
