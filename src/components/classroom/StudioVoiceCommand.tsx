import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { studioUrl } from "./studio-client";
import type { DirectorSkill } from "@/lib/classroom/chalk-engine/lesson-director";
export function StudioVoiceCommand({
  skill,
  disabled,
  onText,
}: {
  skill: DirectorSkill;
  disabled: boolean;
  onText: (text: string) => void;
}) {
  const [state, setState] = useState<"idle" | "starting" | "recording" | "transcribing">("idle");
  const [error, setError] = useState("");
  const session = useRef<AbortController | null>(null),
    recorder = useRef<MediaRecorder | null>(null),
    stream = useRef<MediaStream | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function release() {
    clearTimeout(timer.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }
  useEffect(
    () => () => {
      session.current?.abort();
      if (recorder.current?.state === "recording") recorder.current.stop();
      release();
    },
    [],
  );
  async function start() {
    const sessionId = new AbortController();
    session.current = sessionId;
    setState("starting");
    setError("");
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (sessionId.signal.aborted) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = media;
      const rec = new MediaRecorder(media);
      recorder.current = rec;
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onstop = async () => {
        release();
        if (sessionId.signal.aborted) return;
        setState("transcribing");
        try {
          const type = rec.mimeType || "audio/webm",
            form = new FormData();
          form.append(
            "file",
            new Blob(chunks, { type }),
            type.includes("mp4") ? "command.mp4" : "command.webm",
          );
          const response = await fetch(studioUrl(skill) + "&voice=1", {
            method: "POST",
            body: form,
            signal: AbortSignal.any([sessionId.signal, AbortSignal.timeout(35000)]),
          });
          const data = await response.json();
          if (!response.ok || !data.text?.trim())
            throw Error(data.error || "No clear speech detected");
          if (!sessionId.signal.aborted) onText(data.text);
        } catch (e) {
          if (!sessionId.signal.aborted)
            setError(e instanceof Error ? e.message : "Voice command unavailable");
        } finally {
          if (!sessionId.signal.aborted) setState("idle");
        }
      };
      rec.start();
      setState("recording");
      timer.current = setTimeout(() => {
        if (rec.state === "recording") rec.stop();
      }, 30000);
    } catch {
      release();
      if (!sessionId.signal.aborted) {
        setState("idle");
        setError("Microphone unavailable. Type a command instead.");
      }
    }
  }
  return (
    <div className="space-y-1">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={disabled || state === "starting" || state === "transcribing"}
        onClick={() => (state === "recording" ? recorder.current?.stop() : void start())}
      >
        {state === "recording"
          ? "Stop recording"
          : state === "transcribing"
            ? "Transcribing…"
            : state === "starting"
              ? "Opening microphone…"
              : "Record Burmese / English command"}
      </Button>
      {error && (
        <p role="alert" className="text-xs">
          {error}
        </p>
      )}
    </div>
  );
}
