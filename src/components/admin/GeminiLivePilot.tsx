import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/AuthGate";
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

function CloudConnectionProbe() {
  const { session } = useAuth();
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState("");
  const socketRef = useRef<WebSocket | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => {
    clearTimeout(timerRef.current);
    const ws = socketRef.current;
    socketRef.current = null;
    ws?.close();
  }, []);
  const [httpRunning, setHttpRunning] = useState(false);
  const [httpResult, setHttpResult] = useState("");
  const httpAbort = useRef<AbortController | null>(null);
  useEffect(() => () => httpAbort.current?.abort(), []);
  async function runHttp() {
    if (!session || httpAbort.current) return;
    const controller = new AbortController();
    httpAbort.current = controller;
    setHttpRunning(true);
    setHttpResult("Checking server entry…");
    const timeout = setTimeout(() => controller.abort(), 15000);
    const headers = { Authorization: "Bearer " + session.access_token };
    const lines: string[] = [];
    try {
      const base = "/api/admin/cloud-http-probe";
      const res = await fetch(base, { headers, cache: "no-store", signal: controller.signal });
      lines.push("HTTP status: " + res.status + " · " + (res.headers.get("content-type") ?? "unknown content type"));
      if (!res.ok) throw new Error("HTTP diagnostic unavailable.");
      const data = await res.json() as { diagnostic?: string; websocketPair?: boolean; websocketConstructor?: boolean; readableStream?: boolean; fetch?: boolean };
      if (data.diagnostic !== "cloud-http-v2") throw new Error("Unexpected response: diagnostic server entry not reached.");
      lines.push("Server entry: PASS · Admin authentication: PASS");
      lines.push("WebSocketPair: " + (data.websocketPair ? "available" : "unavailable"));
      lines.push("WebSocket constructor: " + (data.websocketConstructor ? "available (outbound connectivity not tested)" : "unavailable"));
      lines.push("ReadableStream: " + (data.readableStream ? "available" : "unavailable"));
      setHttpResult(lines.join("\n"));
      const stream = await fetch(base + "?stream=1", { headers, cache: "no-store", signal: controller.signal });
      if (!stream.ok || !stream.body || !stream.headers.get("content-type")?.includes("application/x-ndjson")) throw new Error("HTTP streaming endpoint failed: " + stream.status);
      const reader = stream.body.getReader();
      const decoder = new TextDecoder();
      let pending = "";
      const arrivals: number[] = [];
      const start = performance.now();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          pending += decoder.decode(value, { stream: true });
          let index: number;
          while ((index = pending.indexOf("\n")) >= 0) {
            const item = JSON.parse(pending.slice(0, index)) as { sequence?: number };
            pending = pending.slice(index + 1);
            if (item.sequence !== arrivals.length + 1 || arrivals.length >= 3) throw new Error("Unexpected stream sequence");
            arrivals.push(Math.round(performance.now() - start));
          }
        }
      } finally { await reader.cancel().catch(() => {}); }
      if (arrivals.length !== 3) throw new Error("Incomplete stream");
      lines.push("HTTP stream: 3/3 frames received at " + arrivals.join(", ") + " ms");
      lines.push(arrivals[2] - arrivals[0] >= 900 ? "Incremental delivery: PASS" : "Incremental delivery: possibly buffered");
    } catch (error) {
      lines.push(controller.signal.aborted ? "Diagnostic timed out or cancelled" : error instanceof Error ? error.message : "Diagnostic failed");
    } finally {
      clearTimeout(timeout);
      if (httpAbort.current === controller) {
        httpAbort.current = null;
        setHttpRunning(false);
        setHttpResult(lines.join("\n"));
      }
    }
  }
  const [outboundRunning, setOutboundRunning] = useState(false);
  const [outboundResult, setOutboundResult] = useState("");
  const outboundAbort = useRef<AbortController | null>(null);
  useEffect(() => () => outboundAbort.current?.abort(), []);
  async function runOutbound() {
    if (!session || outboundAbort.current) return;
    const controller = new AbortController();
    outboundAbort.current = controller;
    setOutboundRunning(true);
    setOutboundResult("Testing Lovable server to public echo endpoint…");
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch("/api/admin/cloud-http-probe?outbound=1", {
        headers: { Authorization: "Bearer " + session.access_token },
        cache: "no-store", signal: controller.signal,
      });
      if (!res.ok) throw new Error("HTTP diagnostic failed: " + res.status);
      const data = await res.json() as { ok?: boolean; stage?: string; elapsedMs?: number; echoMs?: number };
      if (typeof data.ok !== "boolean" || typeof data.stage !== "string" || typeof data.elapsedMs !== "number") throw new Error("Unexpected diagnostic response");
      setOutboundResult((data.ok ? "PASS" : "FAIL") + ": " + data.stage + " · Total " + data.elapsedMs + " ms" + (typeof data.echoMs === "number" ? " · Echo " + data.echoMs + " ms" : "") + ". Gemini not contacted.");
    } catch (error) {
      setOutboundResult(controller.signal.aborted ? "Diagnostic timed out or cancelled." : error instanceof Error ? error.message : "Diagnostic failed.");
    } finally {
      clearTimeout(timeout);
      if (outboundAbort.current === controller) {
        outboundAbort.current = null;
        setOutboundRunning(false);
      }
    }
  }
  function run() {
    if (!session || socketRef.current) return;
    setRunning(true);
    setResult("Connecting to Lovable Cloud…");
    const url = new URL("/api/admin/cloud-websocket-probe", window.location.origin);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    let ws: WebSocket;
    try { ws = new WebSocket(url); } catch {
      setRunning(false); setResult("Unable to create WebSocket."); return;
    }
    socketRef.current = ws;
    let count = 0;
    let sentAt = 0;
    const delays: number[] = [];
    const finish = (message: string) => {
      if (socketRef.current !== ws) return;
      socketRef.current = null;
      clearTimeout(timerRef.current);
      setRunning(false);
      setResult(message);
      ws.close();
    };
    function ping() { sentAt = performance.now(); ws.send("ping"); }
    timerRef.current = setTimeout(() => finish("Timed out: deployed WebSocket support not verified."), 25000);
    ws.onopen = () => {
      if (socketRef.current === ws) ws.send(JSON.stringify({ token: session.access_token }));
    };
    ws.onmessage = event => {
      if (socketRef.current !== ws) return;
      if (event.data === "ready" && count === 0) ping();
      else if (event.data === "pong") {
        delays.push(Math.round(performance.now() - sentAt));
        count++;
        if (count === 3) finish("PASS: 3/3 Cloud WebSocket echoes. Round-trip times: " + delays.join(", ") + " ms. Gemini not contacted.");
        else ping();
      } else finish("Unexpected diagnostic response.");
    };
    ws.onclose = event => finish("Connection closed (" + event.code + ")" + (event.reason ? ": " + event.reason : ". Check deployment support and admin access."));
    ws.onerror = () => finish("WebSocket handshake or network failed. Check deployed hosting and try again.");
  }
  return <div className="rounded-lg border border-input p-3 space-y-2">
    <h3 className="font-medium">Lovable Cloud connection test</h3>
    <p className="text-xs text-muted-foreground">Tests an authenticated same-origin WebSocket and three fixed echo messages. No microphone, Google requests or AI tokens.</p>
    <button type="button" className="rounded border px-3 py-2 text-sm disabled:opacity-50" disabled={running || !session} onClick={run}>{running ? "Testing…" : "Test Cloud WebSocket"}</button>
    <p role="status" className="text-sm">{result}</p>
    <button type="button" className="rounded border px-3 py-2 text-sm disabled:opacity-50" disabled={httpRunning || !session} onClick={() => void runHttp()}>{httpRunning ? "Checking HTTP…" : "Test Cloud HTTP & Runtime"}</button>
    <p role="status" className="whitespace-pre-wrap text-xs">{httpResult}</p>
    <p className="text-xs text-muted-foreground">Outbound test sends only a fixed diagnostic string to the public Postman echo endpoint from the server. No API key, audio or user data is sent to that endpoint.</p>
    <button type="button" className="rounded border px-3 py-2 text-sm disabled:opacity-50" disabled={outboundRunning || !session} onClick={() => void runOutbound()}>{outboundRunning ? "Testing outbound…" : "Test Cloud Outgoing WebSocket"}</button>
    <p role="status" className="text-sm">{outboundResult}</p>
  </div>;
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
      <CloudConnectionProbe />
    </section>
  );
}
