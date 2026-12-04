import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { TutorVoiceTicket } from "@/lib/tutor/adaptive";

type Phase =
  "preparing" | "buffering" | "playing" | "paused" | "tap" | "complete" | "stopped" | "unavailable";
type Playback = {
  id: string;
  phase: Phase;
  scene: number;
  chunk: number;
  ready: number;
  total: number;
  masterReferenceUnavailable?: boolean;
};
class MasterReferenceUnavailable extends Error {}
type Session = {
  id: string;
  ticket: TutorVoiceTicket;
  player: HTMLAudioElement;
  controller: AbortController;
  url?: string;
  paused: boolean;
  first: boolean;
  index: number;
  bufferStart?: number;
  began: number;
  report: boolean;
};
type Action =
  | "audio"
  | "cancel"
  | "playback_complete"
  | "first_play"
  | "interruption"
  | "brain_ready"
  | "response_ready";
async function requestVoice(
  token: string,
  action: Action,
  signal?: AbortSignal,
  elapsed?: number,
  resume = false,
) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw Error("Please sign in to play Tutor audio.");
  return fetch("/api/tutor-voice", {
    method: "POST",
    signal,
    keepalive: action !== "audio",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${data.session.access_token}`,
    },
    body: JSON.stringify({ token, action, elapsed, resume }),
  });
}
const duration = (since: number) => Math.max(0, Math.round(performance.now() - since));
const report = (session: Session, action: Action, since?: number) => {
  if (session.report || action === "cancel")
    void requestVoice(
      session.ticket.chunks[0].token,
      action,
      undefined,
      since === undefined ? undefined : duration(since),
    ).catch(() => {});
};

export function useTutorVoice() {
  const [state, setState] = useState<Playback | null>(null);
  const current = useRef<Session | null>(null);
  const cache = useRef(new Map<string, Blob>());

  const stop = useCallback((showStopped = true) => {
    const session = current.current;
    if (!session) return;
    current.current = null;
    session.controller.abort();
    session.player.pause();
    session.player.removeAttribute("src");
    session.player.load();
    if (session.url) URL.revokeObjectURL(session.url);
    if (session.index < session.ticket.chunks.length) report(session, "cancel");
    if (showStopped)
      setState((previous) =>
        previous?.id === session.id ? { ...previous, phase: "stopped" } : previous,
      );
  }, []);
  useEffect(() => {
    const leave = () => stop();
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      stop(false);
    };
  }, [stop]);

  const start = useCallback(
    async (id: string, ticket: TutorVoiceTicket, questionAt?: number) => {
      stop(false);
      if (!ticket.chunks.length) return;
      const session: Session = {
        id,
        ticket,
        player: new Audio(),
        controller: new AbortController(),
        paused: false,
        first: true,
        index: 0,
        began: questionAt ?? performance.now(),
        report: questionAt !== undefined,
      };
      current.current = session;
      const signal = session.controller.signal;
      let ready = 0;
      const update = (phase: Phase, scene?: number, chunk?: number, masterReferenceUnavailable = false) => {
        if (current.current !== session) return;
        setState((previous) => ({
          id,
          phase,
          scene: scene ?? (previous?.id === id ? previous.scene : 0),
          chunk: chunk ?? (previous?.id === id ? previous.chunk : 0),
          ready,
          total: ticket.chunks.length,
          masterReferenceUnavailable,
        }));
      };
      const load = async (token: string) => {
        const cached = cache.current.get(token);
        if (cached) return cached;
        const deadline = performance.now() + 7 * 60 * 1000;
        let networkFailures = 0;
        while (performance.now() < deadline) {
          signal.throwIfAborted();
          // Retry the same signed job after a lost response. The server never replays
          // an ambiguous provider submission for this ticket.
          const response = await requestVoice(
            token,
            "audio",
            signal,
            undefined,
            questionAt === undefined,
          ).catch(() => null);
          signal.throwIfAborted();
          if (!response) {
            if (++networkFailures > 2) throw Error("Tutor voice connection unavailable.");
            await new Promise<void>((resolve) => setTimeout(resolve, 1000 * 2 ** networkFailures));
            continue;
          }
          networkFailures = 0;
          if (response.status !== 202) {
            if (!response.ok || !response.headers.get("content-type")?.startsWith("audio/")) {
              const details = response.status === 503 ? await response.json().catch(() => null) : null;
              if (details?.state === "master_reference_unavailable") throw new MasterReferenceUnavailable();
              throw Error("Tutor voice is unavailable.");
            }
            const blob = await response.blob();
            cache.current.set(token, blob);
            if (cache.current.size > 80) cache.current.delete(cache.current.keys().next().value!);
            return blob;
          }
          // Queue wake-up polling has no provider side effect until the server leases this job.
          await new Promise<void>((resolve) => setTimeout(resolve, 2000 + Math.random() * 400));
        }
        throw Error("Tutor voice queue timed out.");
      };
      session.player.preload = "auto";
      session.player.setAttribute("playsinline", "");
      update("preparing", ticket.chunks[0].scene);
      report(session, "brain_ready", session.began);

      try {
        // One producer keeps the shared provider queue serial and runs ahead of playback.
        let rendered = Promise.resolve<Blob | undefined>(undefined);
        const clips = ticket.chunks.map((chunk, index) => {
          const next = rendered.then(async () => {
            signal.throwIfAborted();
            const blob = await load(chunk.token);
            signal.throwIfAborted();
            ready = index + 1;
            if (current.current === session)
              setState((previous) => (previous?.id === id ? { ...previous, ready } : previous));
            if (ready === ticket.chunks.length) report(session, "response_ready", session.began);
            return blob;
          });
          rendered = next;
          void next.catch(() => {});
          return next;
        });
        const warmup = Math.min(clips.length, Math.max(2, Math.ceil(clips.length / 2)));
        // Play an available prefix if a later generation fails during warmup.
        await clips[warmup - 1].catch(() => undefined);
        for (const [index, chunk] of ticket.chunks.entries()) {
          session.index = index;
          const blob = await clips[index];
          signal.throwIfAborted();
          if (session.url) URL.revokeObjectURL(session.url);
          session.url = URL.createObjectURL(blob);
          const player = session.player;
          player.src = session.url;
          await new Promise<void>((resolve, reject) => {
            const abort = () => reject(signal.reason);
            const done = () => {
              signal.removeEventListener("abort", abort);
              resolve();
            };
            signal.addEventListener("abort", abort, { once: true });
            player.onended = () => {
              if (index + 1 < ticket.chunks.length && ready <= index + 1) {
                session.bufferStart = performance.now();
                update("buffering");
              }
              done();
            };
            player.onerror = () => {
              signal.removeEventListener("abort", abort);
              reject(Error("Tutor audio could not play."));
            };
            player.onplaying = () => {
              if (current.current !== session) return;
              if (session.first) {
                session.first = false;
                report(session, "first_play", session.began);
              }
              if (session.bufferStart !== undefined) {
                if (duration(session.bufferStart) >= 250)
                  report(session, "interruption", session.bufferStart);
                session.bufferStart = undefined;
              }
              update("playing", chunk.scene, index);
            };
            player.onwaiting = () => {
              if (!session.paused && player.currentTime > 0 && !player.ended) {
                session.bufferStart ??= performance.now();
                update("buffering");
              }
            };
            if (session.paused) update("paused");
            else
              void player.play().catch(() => {
                if (!session.paused && !signal.aborted) update("tap");
              });
          });
        }
        session.index = ticket.chunks.length;
        report(session, "playback_complete", session.began);
        update("complete");
      } catch (error) {
        if (!signal.aborted) {
          session.controller.abort();
          report(session, "cancel");
          update("unavailable", undefined, undefined, error instanceof MasterReferenceUnavailable);
        }
      }
    },
    [stop],
  );

  function pauseOrResume() {
    const session = current.current;
    if (!session || state?.id !== session.id) return;
    if (state.phase === "playing" || state.phase === "buffering") {
      session.paused = true;
      session.bufferStart = undefined;
      session.player.pause();
      setState({ ...state, phase: "paused" });
    } else if (state.phase === "paused" || state.phase === "tap") {
      session.paused = false;
      if (session.player.ended) setState({ ...state, phase: "buffering" });
      else
        void session.player.play().catch(() => {
          if (current.current === session) setState({ ...state, phase: "tap" });
        });
    }
  }
  return { state, start, stop, pauseOrResume };
}
