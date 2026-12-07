import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { createLivePilotToken } from "@/lib/gemini-live.functions";

type Voice = "Sadaltager" | "Varo" | "Bodi";
type LiveMessage = {
  setupComplete?: object;
  serverContent?: {
    interrupted?: boolean;
    modelTurn?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] };
  };
  usageMetadata?: { totalTokenCount?: number };
  goAway?: object;
};

function encodePcm(samples: Float32Array, rate: number) {
  const n = Math.floor(samples.length * 16000 / rate);
  const bytes = new Uint8Array(n * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * rate / 16000);
    const b = Math.max(a + 1, Math.floor((i + 1) * rate / 16000));
    let sum = 0;
    for (let j = a; j < b; j++) sum += samples[j] ?? 0;
    view.setInt16(i * 2, Math.round(Math.max(-1, Math.min(1, sum / (b - a))) * 32767), true);
  }
  return btoa(String.fromCharCode(...bytes));
}

export function GeminiLivePilot() {
  const mint = useServerFn(createLivePilotToken);
  const [voice, setVoice] = useState<Voice>("Sadaltager");
  const [state, setState] = useState<"idle" | "connecting" | "live">("idle");
  const [error, setError] = useState("");
  const [tokens, setTokens] = useState<number | null>(null);
  const [muted, setMuted] = useState(false);
  const muteRef = useRef(false);
  const generation = useRef(0);
  const cleanup = useRef<(() => void) | null>(null);
  function stop() {
    generation.current++;
    cleanup.current?.();
    cleanup.current = null;
    setState("idle");
  }
  useEffect(() => () => {
    generation.current++;
    cleanup.current?.();
  }, []);
  async function start() {
    if (cleanup.current) return;
    const id = ++generation.current;
    const current = () => generation.current === id;
    setState("connecting");
    setError("");
    setTokens(null);
    setMuted(false);
    muteRef.current = false;
    let mic: MediaStream | undefined;
    let ctx: AudioContext | undefined;
    let socket: WebSocket | undefined;
    let input: MediaStreamAudioSourceNode | undefined;
    let processor: ScriptProcessorNode | undefined;
    let silent: GainNode | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let next = 0;
    let ready = false;
    const playing = new Set<AudioBufferSourceNode>();
    function clearAudio() {
      for (const source of playing) {
        try { source.stop(); } catch { /* already ended */ }
        source.disconnect();
      }
      playing.clear();
      next = 0;
    }
    cleanup.current = () => {
      clearTimeout(timeout);
      ready = false;
      if (processor) processor.onaudioprocess = null;
      processor?.disconnect();
      input?.disconnect();
      silent?.disconnect();
      mic?.getTracks().forEach(t => t.stop());
      clearAudio();
      socket?.close();
      if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
    };
    function fail(message: string) {
      if (!current()) return;
      setError(message);
      stop();
    }
    try {
      ctx = new AudioContext();
      await ctx.resume();
      if (!current()) return;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      if (!current()) { stream.getTracks().forEach(t => t.stop()); return; }
      mic = stream;
      const { token, setup } = await mint({ data: { voice } });
      if (!current()) return;
      socket = new WebSocket("wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=" + encodeURIComponent(token));
      socket.binaryType = "arraybuffer";
      timeout = setTimeout(() => fail("Live connection timed out."), 20000);
      socket.onopen = () => {
        if (current()) socket?.send(JSON.stringify({ setup }));
      };
      socket.onerror = () => { /* close event supplies provider code and reason */ };
      socket.onclose = e => {
        const reason = e.reason.replace(/auth_tokens\/[\w-]+|AIza[\w-]+/g, "[redacted]").slice(0, 240);
        fail("Live session closed during " + (ready ? "audio streaming" : "setup") + " (code " + e.code + ")" + (reason ? ": " + reason : ". No provider reason supplied.") + " Start a new session to retry.");
      };
      socket.onmessage = event => {
        if (!current() || !ctx || !mic || !socket) return;
        try {
          const message = JSON.parse(typeof event.data === "string" ? event.data : new TextDecoder().decode(event.data)) as LiveMessage;
          if (message.setupComplete && !ready) {
            ready = true;
            clearTimeout(timeout);
            timeout = setTimeout(() => { if (current()) stop(); }, 4 * 60000);
            input = ctx.createMediaStreamSource(mic);
            processor = ctx.createScriptProcessor(4096, 1, 1);
            silent = ctx.createGain();
            silent.gain.value = 0;
            processor.onaudioprocess = e => {
              if (!current() || !ready || muteRef.current || socket?.readyState !== WebSocket.OPEN) return;
              if (socket.bufferedAmount > 256000) { fail("Network too slow for live audio."); return; }
              socket.send(JSON.stringify({ realtimeInput: { audio: { mimeType: "audio/pcm;rate=16000", data: encodePcm(e.inputBuffer.getChannelData(0), e.inputBuffer.sampleRate) } } }));
            };
            input.connect(processor);
            processor.connect(silent);
            silent.connect(ctx.destination);
            setState("live");
          }
          if (message.serverContent?.interrupted) clearAudio();
          for (const part of message.serverContent?.modelTurn?.parts ?? []) {
            const audio = part.inlineData;
            if (!audio?.data || !audio.mimeType?.startsWith("audio/pcm")) continue;
            const raw = atob(audio.data);
            if (raw.length % 2) continue;
            const rate = Number(/rate=(\d+)/.exec(audio.mimeType)?.[1] ?? 24000);
            if (rate < 8000 || rate > 48000) continue;
            const buffer = ctx.createBuffer(1, raw.length / 2, rate);
            const samples = buffer.getChannelData(0);
            for (let i = 0; i < samples.length; i++) {
              const v = raw.charCodeAt(2*i) | (raw.charCodeAt(2*i+1) << 8);
              samples[i] = (v >= 32768 ? v - 65536 : v) / 32768;
            }
            const source = ctx.createBufferSource();
            source.buffer = buffer;
            source.connect(ctx.destination);
            playing.add(source);
            source.onended = () => { playing.delete(source); source.disconnect(); };
            next = Math.max(next, ctx.currentTime + 0.03);
            source.start(next);
            next += buffer.duration;
          }
          if (typeof message.usageMetadata?.totalTokenCount === "number") setTokens(message.usageMetadata.totalTokenCount);
          if (message.goAway) fail("Google requested the session to end. Start again to continue.");
        } catch { fail("Unable to process Live audio response."); }
      };
    } catch (e) {
      fail(e instanceof Error ? e.message : "Live session failed.");
    }
  }

  return (
    <section className="rounded-xl border border-input bg-card p-4 space-y-3">
      <h2 className="font-semibold">Gemini 4 Live — Admin pilot</h2>
      <p className="text-sm text-muted-foreground">Direct Google speech-to-speech test. Audio is sent to Google; use only your own non-sensitive test speech. No student data or textbook context. Google usage may incur charges if billing is enabled. Four-minute client session limit.</p>
      <label className="block text-sm">Voice
        <select className="ml-2 rounded border border-input bg-background p-2" value={voice} disabled={state !== "idle"} onChange={e => setVoice(e.target.value as Voice)}>
          <option>Sadaltager</option><option>Varo</option><option>Bodi</option>
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        <button className="rounded bg-primary px-3 py-2 text-primary-foreground disabled:opacity-50" disabled={state !== "idle"} onClick={() => void start()}>Start Live test</button>
        <button className="rounded border px-3 py-2" disabled={state === "idle"} onClick={stop}>Stop</button>
        <button className="rounded border px-3 py-2" disabled={state !== "live"} onClick={() => {
          muteRef.current = !muteRef.current;
          setMuted(muteRef.current);
        }}>{muted ? "Unmute mic" : "Mute mic"}</button>
      </div>
      <p role="status" className="text-sm">{state === "live" ? "Live — speak naturally" : state === "connecting" ? "Connecting…" : "Stopped"}{tokens === null ? "" : " · Reported context tokens: " + tokens}</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
