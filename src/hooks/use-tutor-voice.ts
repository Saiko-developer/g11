import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { TutorVoiceTicket } from "@/lib/tutor/adaptive";

type Phase =
  "preparing" | "buffering" | "playing" | "paused" | "tap" | "complete" | "stopped" | "unavailable";
type VoiceDiagnostic = { model: string; cache: string; reason: string; ms?: number };
type Playback = {
  id: string;
  phase: Phase;
  scene: number;
  chunk: number;
  ready: number;
  total: number;
  diagnostic?: VoiceDiagnostic;
  firstAudioMs?: number;
  requestStatus?: string;
  requestError?: string;
};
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
  changed?: () => void;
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
  const cache = useRef(new Map<string, { blob: Blob; diagnostic: VoiceDiagnostic }>());
  // Stable cumulative tickets arrive from the chat stream. Each session owns its queue.
  const append = useCallback((id: string, ticket: TutorVoiceTicket, final: boolean) => {
    const session = current.current;
    if (!session || session.id !== id || session.ticket.id !== ticket.id) return false;
    if (session.ticket.chunks.some((chunk, index) => chunk.token !== ticket.chunks[index]?.token)) return false;
    if (!session.controller.signal.aborted) {
      session.ticket = { ...ticket, incremental: !final };
      session.changed?.();
      setState((previous) => previous?.id === id ? { ...previous, total: ticket.chunks.length } : previous);
    }
    return true;
  }, []);

  const stop = useCallback((showStopped = true) => {
    const session = current.current;
    if (!session) return;
    current.current = null;
    const alreadyAborted = session.controller.signal.aborted;
    session.controller.abort();
    session.changed?.();
    session.player.pause();
    session.player.removeAttribute("src");
    session.player.load();
    if (session.url) URL.revokeObjectURL(session.url);
    if (!alreadyAborted && session.index < session.ticket.chunks.length) report(session, "cancel");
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
    async (id: string, ticket: TutorVoiceTicket, questionAt?: number, resumeAt = 0, adaptive = false, firstClip = false) => {
      const offset = Math.min(Math.max(0, resumeAt), ticket.chunks.length - 1);
      stop(false);
      if (!ticket.chunks.length) return;
      const session: Session = {
        id,
        ticket,
        player: new Audio(),
        controller: new AbortController(),
        paused: false,
        first: true,
        index: offset,
        began: questionAt ?? performance.now(),
        report: questionAt !== undefined,
      };
      current.current = session;
      const signal = session.controller.signal;
      let ready = offset;
      let requestStatus = "Preparing";
      let requestError: string | undefined;
      const recordRequest = (status: string, error?: string) => {
        requestStatus = status;
        requestError = error;
        if (current.current === session) setState(previous => previous?.id === id ? { ...previous, requestStatus, requestError } : previous);
      };
      const update = (phase: Phase, scene?: number, chunk?: number) => {
        if (current.current !== session) return;
        setState((previous) => ({
          id,
          phase,
          scene: scene ?? (previous?.id === id ? previous.scene : 0),
          chunk: chunk ?? (previous?.id === id ? previous.chunk : 0),
          ready,
          total: session.ticket.chunks.length,
          diagnostic: previous?.id === id ? previous.diagnostic : undefined,
          firstAudioMs: previous?.id === id ? previous.firstAudioMs : undefined,
          requestStatus,
          requestError,
        }));
      };
      const load = async (token: string) => {
        // Join the same signed job through the existing queue instead of waiting
        // on a potentially slow prefetch HTTP request. Cache and lease prevent duplicate submissions.
        const cached = cache.current.get(token);
        if (cached) { recordRequest("Browser cache"); return { ...cached, diagnostic: { ...cached.diagnostic, cache: "browser" } }; }
        const deadline = performance.now() + 7 * 60 * 1000;
        let networkFailures = 0;
        let safeFailures = 0;
        while (performance.now() < deadline) {
          signal.throwIfAborted();
          // Retry the same signed job after a lost response. The server never replays
          // an ambiguous provider submission for this ticket.
          recordRequest("Requesting audio");
          const response = await requestVoice(
            token,
            "audio",
            signal,
            undefined,
            questionAt === undefined || safeFailures > 0,
          ).catch(() => null);
          signal.throwIfAborted();
          if (!response) {
            recordRequest("Network error", "Audio request did not return a response");
            if (++networkFailures > 2) throw Error("Tutor voice connection unavailable.");
            await new Promise<void>((resolve) => setTimeout(resolve, 1000 * 2 ** networkFailures));
            continue;
          }
          recordRequest("HTTP " + response.status, response.ok ? undefined : "Audio request returned HTTP " + response.status);
          if (response.status === 502 || response.status === 503) {
            // A preview bridge refusal made before the handler ran is a lost response:
            // poll the same signed job; the server lease prevents a duplicate submission.
            const diagnostic = await response.clone().text().catch(() => "");
            if (/Dev server returned 50[23] for POST \/api\/tutor-voice before the app handler ran\./u.test(diagnostic)) {
              await response.body?.cancel().catch(() => undefined);
              if (++networkFailures > 3) throw Error("Tutor voice connection unavailable.");
              await new Promise<void>((resolve) => setTimeout(resolve, 2000 * networkFailures));
              continue;
            }
          }
          networkFailures = 0;
          // 429 = provider cooldown (retryable); 503 kept for older servers.
          if (response.status === 429 || response.status === 503) {
            const info = await response.json().catch(() => null);
            // Only the server can authorize another provider submission. A lost
            // response is ambiguous: poll the same signed job, never invent a new one.
            if (info?.state !== "retryable" || ++safeFailures > 3)
              throw Error("Tutor voice is unavailable.");
            const retryAfter = Number(response.headers.get("Retry-After")) || 2;
            const delay = Math.max(2, retryAfter) * 1000 + 250;
            if (performance.now() + delay >= deadline) throw Error("Tutor voice retry cooldown exceeds the waiting limit.");
            await new Promise<void>((resolve) => setTimeout(resolve, delay));
            continue;
          }
          if (response.status !== 202) {
            if (!response.ok || !response.headers.get("content-type")?.startsWith("audio/"))
              throw Error("Tutor voice is unavailable.");
            const blob = await response.blob();
            if (!blob.size) throw Error("Tutor voice returned empty audio.");
            const ms = response.headers.get("X-Tutor-Voice-Ms");
            const diagnostic = { model: response.headers.get("X-Tutor-Voice-Model") ?? "unknown", cache: response.headers.get("X-Tutor-Voice-Cache") ?? "unknown", reason: response.headers.get("X-Tutor-Voice-Reason") ?? "not_reported", ...(ms && Number.isFinite(Number(ms)) ? { ms: Number(ms) } : {}) };
            const result = { blob, diagnostic };
            recordRequest("Audio received");
            cache.current.set(token, result);
            if (cache.current.size > 80) cache.current.delete(cache.current.keys().next().value!);
            return result;
          }
          // Queue wake-up polling has no provider side effect until the server leases this job.
          await new Promise<void>((resolve) => setTimeout(resolve, 2000 + Math.random() * 400));
        }
        throw Error("Tutor voice queue timed out.");
      };
      session.player.preload = "auto";
      session.player.setAttribute("playsinline", "");
      setState({ id, phase: "preparing", scene: ticket.chunks[offset].scene, chunk: offset, ready, total: ticket.chunks.length, requestStatus });
      if (!ticket.incremental) report(session, "brain_ready", session.began);

      try {
        const waitForChange = () => new Promise<void>((resolve) => {
          // Both the playback and producer waiters share one notification fanout.
          const previous = session.changed;
          session.changed = () => { previous?.(); resolve(); };
        });
        const clips: Blob[] = [];
        const diagnostics: VoiceDiagnostic[] = [];
        const audioSeconds: number[] = [];
        const generationSeconds: number[] = [];
        const measureAudio = (blob: Blob) => new Promise<number>((resolve) => {
          const audio = new Audio();
          const url = URL.createObjectURL(blob);
          let done = false;
          const finish = (value: number) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            signal.removeEventListener("abort", abort);
            audio.onloadedmetadata = null;
            audio.onerror = null;
            audio.removeAttribute("src");
            URL.revokeObjectURL(url);
            resolve(Number.isFinite(value) && value > 0 ? value : 0);
          };
          const abort = () => finish(0);
          const timer = setTimeout(abort, 1500);
          signal.addEventListener("abort", abort, { once: true });
          audio.preload = "metadata";
          audio.onloadedmetadata = () => finish(audio.duration);
          audio.onerror = abort;
          audio.src = url;
        });
        let producerFailure: unknown;
        let producerFailed = false;
        const producer = (async () => {
          try {
            for (let index = offset; ; index++) {
              while (index >= session.ticket.chunks.length && session.ticket.incremental) {
                signal.throwIfAborted();
                await waitForChange();
              }
              signal.throwIfAborted();
              const chunk = session.ticket.chunks[index];
              if (!chunk) break;
              const began = performance.now();
              const { blob, diagnostic } = await load(chunk.token);
              diagnostics[index] = diagnostic;
              signal.throwIfAborted();
              if (adaptive) {
                generationSeconds[index] = (performance.now() - began) / 1000;
                audioSeconds[index] = await measureAudio(blob);
              }
              signal.throwIfAborted();
              clips[index] = blob;
              ready = index + 1;
              if (current.current === session)
                setState((previous) => previous?.id === id ? { ...previous, ready, total: session.ticket.chunks.length } : previous);
              session.changed?.();
              session.changed = undefined;
            }
            report(session, "response_ready", session.began);
          } catch (error) {
            producerFailed = true;
            producerFailure = error;
          } finally {
            session.changed?.();
            session.changed = undefined;
          }
        })();
        const awaitClip = async (index: number) => {
          while (!clips[index]) {
            signal.throwIfAborted();
            if (producerFailed) throw producerFailure;
            if (!session.ticket.incremental && index >= session.ticket.chunks.length) return undefined;
            await waitForChange();
          }
          return clips[index];
        };
        // Start only when two clips are ready, or the final answer contains just one.
        await awaitClip(firstClip ? offset : offset + 1);
        if (adaptive && clips[offset + 1]) {
          const generation = (generationSeconds[offset] + generationSeconds[offset + 1]) / 2;
          let buffered = audioSeconds[offset] + audioSeconds[offset + 1];
          // At most two additional clips. Avoid extra waiting for short replies
          // or when audio is being generated faster than it is consumed.
          for (let index = offset + 2; index < offset + 4 &&
            buffered > 0 && buffered < generation * 2 &&
            (session.ticket.incremental || index < session.ticket.chunks.length); index++) {
            if (!(await awaitClip(index))) break;
            buffered += audioSeconds[index] || 0;
          }
        }
        for (let index = offset; ; index++) {
          session.index = index;
          const blob = await awaitClip(index);
          if (!blob) break;
          const chunk = session.ticket.chunks[index];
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
              if ((session.ticket.incremental || index + 1 < session.ticket.chunks.length) && ready <= index + 1) {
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
              setState(previous => previous?.id === id ? { ...previous, diagnostic: diagnostics[index], firstAudioMs: previous.firstAudioMs ?? duration(session.began) } : previous);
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
        await producer;
        session.index = session.ticket.chunks.length;
        report(session, "playback_complete", session.began);
        update("complete");
      } catch {
        if (!signal.aborted) {
          session.controller.abort();
          session.changed?.();
          // Keep the first unplayed clip index; explicit resume reuses signed jobs.
          // Do not cancel queued jobs here: a resume may recover their stored output.
          update("unavailable", session.ticket.chunks[session.index]?.scene, session.index);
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
  return { state, start, stop, pauseOrResume, append };
}
