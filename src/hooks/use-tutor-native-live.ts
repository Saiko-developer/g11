import { useCallback, useEffect, useRef, useState } from "react";
import { PopupCloudTransport } from "@/lib/popup-cloud-transport";
export type TutorLiveResult = { transcript: string; boards: string[]; partial: boolean };
type LiveState = { phase: "idle" | "connecting" | "waiting" | "playing" | "complete" | "failed"; boards: string[]; transcript: string; firstAudioMs?: number; error?: string; model?: string; frames?: number; tools?: number; turnEnds?: number; setupMs?: number; retry?: string };
const initial: LiveState = { phase: "idle", boards: [], transcript: "" };
export function useTutorNativeLive(grade:10|11|12=10) {
  const [state, setState] = useState<LiveState>(initial);
  const cancel = useRef<(() => void) | null>(null);
  const stop = useCallback(() => { cancel.current?.(); cancel.current = null; setState(initial); }, []);
  useEffect(() => () => { cancel.current?.(); }, []);
  const start = useCallback(async (question: string, history: string, onComplete: (result: TutorLiveResult) => void, onFallback: (reason: string) => void) => {
    cancel.current?.();
    const began = performance.now();
    let closed = false, delivered = false, turnComplete = false;
    let ctx: AudioContext | undefined, socket: PopupCloudTransport | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let next = 0, transcript = "";
    let frames = 0, tools = 0, turnEnds = 0;
    let recoveringEmptyTurn = false;
    const boards: string[] = [];
    const sources = new Set<AudioBufferSourceNode>();
    const update = (patch: Partial<LiveState>) => { if (!closed) setState(old => ({ ...old, ...patch })); };
    const cleanup = () => {
      if (closed) return;
      closed = true; clearTimeout(timer);
      socket?.close();
      for (const source of sources) { try { source.stop(); } catch {} try { source.disconnect(); } catch {} }
      sources.clear();
      if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
      if (cancel.current === cleanup) cancel.current = null;
    };
    cancel.current = cleanup;
    setState({ ...initial, phase: "connecting" });
    const finish = () => {
      if (closed || !turnComplete || sources.size) return;
      if (!delivered) { fail("No playable Live audio received (PCM frames: " + frames + ", tools: " + tools + ", turn ends: " + turnEnds + ")"); return; }
      update({ phase: "complete", transcript, boards: [...boards] });
      cleanup();
      onComplete({ transcript, boards: [...boards], partial: false });
    };
    function fail(reason: string) {
      if (closed) return;
      update({ phase: "failed", error: reason });
      cleanup();
      // Never replay the full answer automatically once any Live audio was scheduled.
      if (delivered) onComplete({ transcript, boards: [...boards], partial: true });
      else onFallback(reason);
    }
    try {
      ctx = new AudioContext();
      await ctx.resume();
      if (closed) return;
      socket = new PopupCloudTransport({ grade, lesson: "", section: "", tutor: { question, history } });
      timer = setTimeout(() => fail("Live setup / first audio timeout"), 20000);
      socket.onclose = e => fail(e.reason.slice(0, 240));
      socket.onmessage = event => {
        if (closed || !ctx) return;
        try {
          const message = JSON.parse(event.data);
          if (message.setupComplete) update({ phase: "waiting", setupMs: Math.round(performance.now() - began) });
          if (typeof message.tutorRetry === "string") {
            recoveringEmptyTurn = true;
            update({ retry: message.tutorRetry });
            // A recovery request can interrupt the previous empty provider turn.
            // Give the single recovery attempt its own bounded first-audio window.
            if (!delivered) {
              clearTimeout(timer);
              timer = setTimeout(() => fail("Live recovery / first audio timeout"), 20000);
            }
          }
          if (Array.isArray(message.toolCall?.functionCalls)) { tools += message.toolCall.functionCalls.length; update({ tools }); }
          if (typeof message.tutorBoard === "string" && boards.length < 20) {
            boards.push(message.tutorBoard.slice(0, 4000));
            update({ boards: [...boards] });
          }
          const content = message.serverContent;
          if (!content) return;
          if (content.interrupted) {
            if (!delivered && recoveringEmptyTurn) {
              // Ignore the interrupted empty turn, not an interrupted audible reply.
              // The existing recovery deadline still guarantees fallback on failure.
              return;
            }
            fail("Live turn interrupted"); return;
          }
          if (typeof content.outputTranscription?.text === "string") {
            transcript = (transcript + content.outputTranscription.text).slice(0, 24000);
            update({ transcript });
          }
          for (const part of content.modelTurn?.parts ?? []) {
            const audio = part.inlineData;
            if (part.thought || !audio?.data || !audio.mimeType?.startsWith("audio/pcm")) continue;
            frames++; update({ frames });
            const raw = atob(audio.data);
            if (raw.length < 4 || raw.length % 2) continue;
            const rate = Number(/rate=(\d+)/.exec(audio.mimeType)?.[1] ?? 24000);
            if (rate < 8000 || rate > 48000 || raw.length > 960000) continue;
            const buffer = ctx.createBuffer(1, raw.length / 2, rate);
            const samples = buffer.getChannelData(0);
            for (let i = 0; i < samples.length; i++) {
              const value = raw.charCodeAt(2*i) | (raw.charCodeAt(2*i+1) << 8);
              samples[i] = (value >= 32768 ? value - 65536 : value) / 32768;
            }
            if (!samples.some(value => Math.abs(value) > 0.0001)) continue;
            const source = ctx.createBufferSource();
            source.buffer = buffer; source.connect(ctx.destination);
            sources.add(source);
            source.onended = () => { sources.delete(source); source.disconnect(); finish(); };
            next = Math.max(next, ctx.currentTime + 0.03);
            source.start(next); next += buffer.duration;
            if (!delivered) {
              delivered = true; recoveringEmptyTurn = false; clearTimeout(timer);
              timer = setTimeout(() => fail("Live turn timed out"), 180000);
              update({ phase: "playing", model: "gemini-4-live", firstAudioMs: Math.round(performance.now() - began) });
            }
          }
          if (content.turnComplete) { turnEnds++; update({ turnEnds }); turnComplete = true; finish(); }
          if (message.goAway && !turnComplete) fail("Live session ended");
        } catch { fail("Unable to process Live response"); }
      };
    } catch { fail("Live audio unavailable"); }
  }, [grade]);
  return { state, start, stop };
}
