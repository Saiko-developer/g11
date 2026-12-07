import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { createLivePilotToken } from "@/lib/gemini-live.functions";

type LiveMessage = {
  setupComplete?: object;
  serverContent?: {
    interrupted?: boolean;
    turnComplete?: boolean;
    generationComplete?: boolean;
    modelTurn?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] };
  };
  usageMetadata?: { totalTokenCount?: number; promptTokenCount?: number; responseTokenCount?: number; promptTokensDetails?: { modality?: string; tokenCount?: number }[] };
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

export function usePopupLiveVoice() {
  const mint = useServerFn(createLivePilotToken);
  const [state, setState] = useState<"idle" | "connecting" | "live">("idle");
  const [error, setError] = useState("");
  const [tokens, setTokens] = useState<number | null>(null);
  const [usage, setUsage] = useState<{ input?: number; output?: number; audio?: number; setupChars?: number; sentAudioMs?: number; firstAudioMs?: number }>({});
  const resumeTurn = useRef<(() => Promise<void>) | null>(null);
  const contextKey = useRef("");
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [micTracks, setMicTracks] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [awaitingReply, setAwaitingReply] = useState(false);
  const muteRef = useRef(false);
  const generation = useRef(0);
  const cleanup = useRef<(() => void) | null>(null);
  function stop() {
    generation.current++;
    cleanup.current?.();
    cleanup.current = null;
    resumeTurn.current = null;
    contextKey.current = "";
    setState("idle");
    setMicTracks(0);
    setUploading(false);
    setSpeaking(false);
    setAwaitingReply(false);
  }
  useEffect(() => () => {
    generation.current++;
    cleanup.current?.();
    cleanup.current = null;
    resumeTurn.current = null;
  }, []);
  async function start(popup: { grade: 10 | 11 | 12; lesson: string; section: string }) {
    const key = JSON.stringify(popup);
    if (cleanup.current) {
      if (!resumeTurn.current) return;
      if (contextKey.current === key) { await resumeTurn.current(); return; }
      stop();
    }
    contextKey.current = key;
    const id = ++generation.current;
    const current = () => generation.current === id;
    setState("connecting");
    setMicTracks(0);
    setUploading(false);
    setError("");
    setTokens(null);
    setUsage({});
    setSpeaking(false);
    setAwaitingReply(false);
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
    let inputEnded = false;
    let turnComplete = false;
    let voiced = false;
    let voicedMs = 0;
    let quietMs = 0;
    let capturedMs = 0;
    let noise = 0.01;
    let sentAudioMs = 0;
    let questionEnd = 0;
    let firstAudio = false;
    let restarting = false;
    const playing = new Set<AudioBufferSourceNode>();
    function releaseCapture() {
      // Gate uploads before touching Web Audio; always release tracks even if a node fails to disconnect.
      if (processor) processor.onaudioprocess = null;
      for (const node of [processor, input, silent]) {
        try { node?.disconnect(); } catch { /* already disconnected */ }
      }
      processor = undefined; input = undefined; silent = undefined;
      const tracks = mic?.getTracks() ?? [];
      for (const track of tracks) { track.enabled = false; track.stop(); }
      mic = undefined;
      if (current()) { setMicTracks(tracks.filter(t => t.readyState === "live").length); setUploading(false); }
    }
    function registerMic(stream: MediaStream) {
      mic = stream;
      const sync = () => { if (current() && mic === stream) setMicTracks(stream.getAudioTracks().filter(t => t.readyState === "live").length); };
      stream.getAudioTracks().forEach(t => t.addEventListener("ended", sync, { once: true }));
      sync();
    }
    function finishInput(signalEnd: boolean) {
      if (inputEnded) return;
      inputEnded = true;
      questionEnd = performance.now();
      if (current()) setUsage(old => ({ ...old, sentAudioMs: Math.round(sentAudioMs) }));
      releaseCapture();
      if (current()) setAwaitingReply(true);
      if (signalEnd && socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
      }
    }
    function finishIfDrained() {
      if (current() && turnComplete && !playing.size && ready) {
        setAwaitingReply(false);
        setSpeaking(false);
        setState("idle");
        resumeTurn.current = nextQuestion;
      }
    }
    function clearAudio() {
      for (const source of playing) {
        try { source.stop(); } catch { /* already ended */ }
        source.disconnect();
      }
      playing.clear();
      next = 0;
      if (current()) setSpeaking(false);
    }
    cleanup.current = () => {
      clearTimeout(timeout);
      ready = false;
      inputEnded = true;
      releaseCapture();
      clearAudio();
      socket?.close();
      if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
    };
    function fail(message: string) {
      if (!current()) return;
      setError(message);
      stop();
    }
    async function nextQuestion() {
      if (!current() || !ready || restarting || !ctx || socket?.readyState !== WebSocket.OPEN) return;
      restarting = true;
      resumeTurn.current = null;
      setState("connecting");
      setError("");
      try {
        await ctx.resume();
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
        if (!current()) { stream.getTracks().forEach(t => t.stop()); return; }
        registerMic(stream);
        inputEnded = false; turnComplete = false; voiced = false; voicedMs = 0; quietMs = 0; capturedMs = 0; noise = 0.01; sentAudioMs = 0; questionEnd = 0; firstAudio = false;
        setTokens(null);
        setMuted(false); muteRef.current = false;
        setUsage(old => ({ setupChars: old.setupChars }));
        beginCapture();
      } catch { fail("Unable to restart microphone."); }
      finally { restarting = false; }
    }
    function beginCapture() {
      if (!ctx || !mic) return;
      input = ctx.createMediaStreamSource(mic);
      processor = ctx.createScriptProcessor(4096, 1, 1);
      silent = ctx.createGain();
      silent.gain.value = 0;
      processor.onaudioprocess = e => {
        if (!current() || !ready || inputEnded || muteRef.current || !mic?.getAudioTracks().some(t => t.readyState === "live" && t.enabled) || socket?.readyState !== WebSocket.OPEN) return;
        if (socket.bufferedAmount > 256000) { fail("Network too slow for live audio."); return; }
        const samples = e.inputBuffer.getChannelData(0);
        const ms = samples.length / e.inputBuffer.sampleRate * 1000;
        let energy = 0;
        for (const value of samples) energy += value * value;
        const rms = Math.sqrt(energy / samples.length);
        capturedMs += ms;
        if (capturedMs <= 400) noise = Math.max(noise, rms);
        else if (rms > Math.max(0.015, noise * 2.2)) { voicedMs += ms; quietMs = 0; if (voicedMs >= 200) voiced = true; }
        else if (voiced) quietMs += ms;
        else noise = noise * 0.95 + rms * 0.05;
        socket.send(JSON.stringify({ realtimeInput: { audio: { mimeType: "audio/pcm;rate=16000", data: encodePcm(samples, e.inputBuffer.sampleRate) } } }));
        sentAudioMs += ms;
        if (voiced && (quietMs >= 1800 || capturedMs >= 45000)) finishInput(true);
        else if (!voiced && capturedMs >= 20000) stop();
      };
      input.connect(processor);
      processor.connect(silent);
      silent.connect(ctx.destination);
      setUploading(true);
      setState("live");
    }
    try {
      ctx = new AudioContext();
      await ctx.resume();
      if (!current()) return;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      if (!current()) { stream.getTracks().forEach(t => t.stop()); return; }
      registerMic(stream);
      const { token, setup } = await mint({ data: { voice: "Sadaltager", popup } });
      if (!current()) return;
      setUsage({ setupChars: setup.systemInstruction.parts[0].text.length });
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
        if (!current() || !ctx || !socket) return;
        try {
          const message = JSON.parse(typeof event.data === "string" ? event.data : new TextDecoder().decode(event.data)) as LiveMessage;
          if (message.setupComplete && !ready) {
            ready = true;
            clearTimeout(timeout);
            timeout = setTimeout(() => { if (current()) stop(); }, 4 * 60000);
            beginCapture();
          }
          if (message.serverContent?.interrupted) clearAudio();
          for (const part of message.serverContent?.modelTurn?.parts ?? []) {
            const audio = part.inlineData;
            if (!audio?.data || !audio.mimeType?.startsWith("audio/pcm")) continue;
            finishInput(false); // Never capture or upload the teacher’s own spoken reply.
            if (!firstAudio) { firstAudio = true; const elapsed = Math.round(performance.now() - questionEnd); setUsage(old => ({ ...old, firstAudioMs: elapsed })); }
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
            source.onended = () => { playing.delete(source); source.disconnect(); finishIfDrained(); };
            setAwaitingReply(false);
            setSpeaking(true);
            next = Math.max(next, ctx.currentTime + 0.03);
            source.start(next);
            next += buffer.duration;
          }
          const meta = message.usageMetadata;
          if (typeof meta?.totalTokenCount === "number") setTokens(meta.totalTokenCount);
          if (meta) setUsage(old => ({ ...old, input: meta.promptTokenCount ?? old.input, output: meta.responseTokenCount ?? old.output, audio: meta.promptTokensDetails?.find(x => x.modality === "AUDIO")?.tokenCount ?? old.audio }));
          if (message.serverContent?.turnComplete) { finishInput(false); turnComplete = true; finishIfDrained(); }
          if (message.goAway && current()) fail("Google requested the session to end. Start again to continue.");
        } catch { fail("Unable to process Live audio response."); }
      };
    } catch (e) {
      fail(e instanceof Error ? e.message : "Live session failed.");
    }
  }

  return { state, speaking, awaitingReply, micTracks, uploading, muted, error, tokens, usage, start, stop, toggleMute: () => { muteRef.current = !muteRef.current; setMuted(muteRef.current); } };
}
