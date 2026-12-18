import { useRef, useState } from "react";
import type { ReadingLesson } from "@/lib/classroom/types";
import type { PopupCloudContext } from "@/lib/popup-cloud-transport";
import type { useClassroom } from "./useClassroom";

/** Read only the active board, excluding outgoing animations and closed transcript details. */
export function classroomScreenText(root: HTMLElement | null) {
  const board = root?.querySelector("[data-saya-classroom-board]");
  if (!board) return "";
  const copy = board.cloneNode(true) as HTMLElement;
  for (const node of copy.querySelectorAll("button, script, style, [hidden], [aria-hidden='true'], [inert], [data-board-chrome]")) node.remove();
  for (const node of copy.querySelectorAll("details:not([open])")) node.remove();
  for (const node of copy.querySelectorAll("p, li, h1, h2, h3, h4, tr")) node.after("\n");
  return (copy.textContent ?? "").split("\n").map(line => line.trim()).filter(Boolean).join("\n");
}

export function classroomVoiceContext(lesson: ReadingLesson, narration: string, screen: string): PopupCloudContext {
  const title = `Grade ${lesson.grade} English · Unit ${lesson.unit ?? 1} · ${lesson.section ?? "reading"}`;
  return {
    classroom: true,
    grade: lesson.grade,
    lesson: `${title}\n${lesson.title}\n\nCurrent approved teaching narration:\n${narration}`.slice(0, lesson.grade === 10 ? 8000 : 40000),
    section: `${title}\n${lesson.title}\n\nCurrent visible whiteboard:\n${screen || narration}`.slice(0, lesson.grade === 10 ? 8000 : 16000),
  };
}

export function useClassroomVoice(
  lesson: ReadingLesson,
  engine: ReturnType<typeof useClassroom>,
  narration: string,
  options?: { pauseOtherAudio?: () => void; canResume?: boolean },
) {
  const root = useRef<HTMLDivElement>(null);
  const [request, setRequest] = useState<PopupCloudContext | null>(null);
  const active = useRef(false);
  const resumeAfter = useRef(false);
  const open = () => {
    if (active.current || !engine.published) return;
    active.current = true;
    resumeAfter.current = engine.playing || engine.loading;
    const snapshot = classroomVoiceContext(lesson, narration, classroomScreenText(root.current));
    engine.pause();
    options?.pauseOtherAudio?.();
    setRequest(snapshot);
  };
  const close = () => {
    if (!active.current) return;
    active.current = false;
    setRequest(null);
    if (resumeAfter.current && options?.canResume !== false) engine.resume();
    resumeAfter.current = false;
  };
  return { root, request, open, close, asking: request !== null };
}
