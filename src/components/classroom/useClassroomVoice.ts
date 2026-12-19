import type { FollowupBoard } from "@/lib/classroom/chalk-engine/lesson";
import { useRef, useState } from "react";
import type { ReadingLesson } from "@/lib/classroom/types";
import type { PopupCloudContext } from "@/lib/popup-cloud-transport";
import type { useClassroom } from "./useClassroom";

/** Read only the active board, excluding outgoing animations and closed transcript details. */
export function classroomScreenText(root: HTMLElement | null) {
  const board = root?.querySelector("[data-saya-classroom-board]");
  if (!board) return "";
  const copy = board.cloneNode(true) as HTMLElement;
  for (const node of copy.querySelectorAll("button:not([data-board-element]), script, style, [hidden], [aria-hidden='true'], [inert], [data-board-chrome], [data-visual-toolbar]")) node.remove();
  for (const node of copy.querySelectorAll("details:not([open])")) node.remove();
  for (const node of copy.querySelectorAll("[data-board-element], [data-board-token]")) node.after(" ");
  for (const node of copy.querySelectorAll("[data-board-summary]")) node.replaceWith(document.createTextNode(node.getAttribute("data-board-summary") ?? ""));
  for (const node of copy.querySelectorAll("p, li, h1, h2, h3, h4, tr")) node.after("\n");
  return (copy.textContent ?? "").split("\n").map(line => line.trim()).filter(Boolean).join("\n");
}

export function classroomVoiceContext(lesson: ReadingLesson, narration: string, screen: string, playback?: {cursor: number; elapsed: number}): PopupCloudContext {
  const title = `Grade ${lesson.grade} English · Unit ${lesson.unit ?? 1} · ${lesson.section ?? "reading"}`;
  const position = playback && Number.isFinite(playback.elapsed) && Number.isInteger(playback.cursor) ? `\nClip ${playback.cursor+1} · paused at ${Math.max(0, Math.floor(playback.elapsed))} seconds. Screen may show a manually selected reference. Do not assume later narration has played.` : "";
  return {
    classroom: true,
    grade: lesson.grade,
    lesson: `${title}\n${lesson.title}\n\nCurrent approved teaching narration:\n${narration}`.slice(0, lesson.grade === 10 ? 8000 : 40000),
    section: `${title}\n${lesson.title}${position}\n\nCurrent visible whiteboard:\n${screen || narration}`.slice(0, lesson.grade === 10 ? 8000 : 16000),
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
  const [followup, setFollowup] = useState<FollowupBoard | null>(null);
  const active = useRef(false);
  const resumeAfter = useRef(false);
  const openAbout = (focus?: string) => {
    if (active.current || !engine.published) return;
    active.current = true;
    resumeAfter.current = engine.playing || engine.loading;
    const snapshot = classroomVoiceContext(lesson, narration, classroomScreenText(root.current), {cursor: engine.boardCursor, elapsed: engine.boardSeconds});
    if (focus?.trim()) snapshot.section = (
      `Student selected this visible teaching point to ask about:\n${focus.trim().slice(0, 1000)}\n\n${snapshot.section}`
    ).slice(0, lesson.grade === 10 ? 8000 : 16000);
    engine.pause();
    options?.pauseOtherAudio?.();
    setRequest(snapshot);
  };
  const open = () => openAbout();
  const close = () => {
    if (!active.current) return;
    active.current = false;
    setRequest(null);
    setFollowup(null);
    if (resumeAfter.current && options?.canResume !== false) engine.resume();
    resumeAfter.current = false;
  };
  return { root, request, open, openAbout, close, followup, setFollowup, asking: request !== null };
}
