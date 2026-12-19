import { followupSchema, type FollowupBoard } from "@/lib/classroom/chalk-engine/lesson";
import { cleanMicConstraints, createSpeechGate } from "@/lib/voice-input";
import { useEffect, useRef, useState } from "react";
import { PopupCloudTransport, type PopupCloudContext } from "@/lib/popup-cloud-transport";

export type JarvisVoiceProposal={unit:number;skill:"reading"|"vocabulary"|"grammar"|"listening"|"speaking"|"writing";limit?:number};
export type JarvisAudioProposal={scope:{grade:10|11|12;unit:number;skill:JarvisVoiceProposal["skill"]};clips:{id:string;hash:string;lesson:string;order:number}[]};
type LiveMessage = {
  classroomDrawing?: unknown;
  jarvisAudioProposal?:JarvisAudioProposal;
  jarvisProposal?: JarvisVoiceProposal;
  jarvisRetry?: {inputChars:number;outputChars:number;audioFrames:number};
  jarvisTurnStats?: {inputChars:number;outputChars:number;audioFrames:number;retries:number};
  setupComplete?: object;
  speakingReady?: boolean;
  durationMs?: number;
  relayRetrieval?: { totalCalls: number; totalChars: number; turnCalls: number; turnChars: number; repeatedCalls: number; last?: { requested?: string; actual?: string; reason?: string } };
  serverContent?: {
    interrupted?: boolean;
    turnComplete?: boolean;
    generationComplete?: boolean;
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    modelTurn?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] };
  };
  usageMetadata?: { totalTokenCount?: number; promptTokenCount?: number; responseTokenCount?: number; cachedContentTokenCount?: number; toolUsePromptTokenCount?: number; promptTokensDetails?: { modality?: string; tokenCount?: number }[] };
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

export function usePopupLiveVoice(onJarvisProposal?:(proposal:JarvisVoiceProposal)=>void,onAudioProposal?:(proposal:JarvisAudioProposal)=>void, onDrawing?:(board:FollowupBoard)=>void) {
  const drawingRef=useRef(onDrawing);drawingRef.current=onDrawing;
  const audioProposalRef=useRef(onAudioProposal);audioProposalRef.current=onAudioProposal;
  const proposalRef=useRef(onJarvisProposal);proposalRef.current=onJarvisProposal;
  const [level,setLevel]=useState(0);
  const lastLevel=useRef(0);
  const [state, setState] = useState<"idle" | "connecting" | "live">("idle");
  const [error, setError] = useState("");
  const [tokens, setTokens] = useState<number | null>(null);
  const [usage, setUsage] = useState<{ input?: number; output?: number; audio?: number; setupChars?: number; sentAudioMs?: number; firstAudioMs?: number; inputTranscript?: string; outputTranscript?: string; retrieval?: LiveMessage["relayRetrieval"]; cached?: number; toolPrompt?: number }>({});
  const [sessionSeconds, setSessionSeconds] = useState(240);
  const [history, setHistory] = useState<{role:"student"|"ai";text:string}[]>([]);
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
    setLevel(0);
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
  async function start(popup: PopupCloudContext) {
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
    setHistory([]);
    setSessionSeconds(240);
    setSpeaking(false);
    setAwaitingReply(false);
    setMuted(false);
    muteRef.current = false;
    let mic: MediaStream | undefined;
    let ctx: AudioContext | undefined;
    let socket: PopupCloudTransport | undefined;
    let input: MediaStreamAudioSourceNode | undefined;
    let processor: ScriptProcessorNode | undefined;
    let silent: GainNode | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let next = 0;
    let ready = false;
    let inputEnded = false;
    let turnComplete = false;
    let voiced = false;
    let gate = createSpeechGate();
    let quietMs = 0;
    let capturedMs = 0;
    let highpass: BiquadFilterNode | undefined;
    let lowpass: BiquadFilterNode | undefined;
    let sentAudioMs = 0;
    let questionEnd = 0;
    let firstAudio = false;
    let studentText = "", assistantText = "";
    let responseTimeout: ReturnType<typeof setTimeout> | undefined;
    let restarting = false;
    let activityStarted = false;
    let jarvisSpeechMs=0,jarvisQuietMs=0;
    let jarvisAudioFrames=0;
    let jarvisStats:LiveMessage["jarvisTurnStats"];
    let preRoll: string[] = [];
    let pendingQuiet: { frame: string; ms: number }[] = [];
    const playing = new Set<AudioBufferSourceNode>();
    function releaseCapture() {
      // Gate uploads before touching Web Audio; always release tracks even if a node fails to disconnect.
      if (processor) processor.onaudioprocess = null;
      for (const node of [processor, input, silent, highpass, lowpass]) {
        try { node?.disconnect(); } catch { /* already disconnected */ }
      }
      processor = undefined; input = undefined; silent = undefined; highpass = undefined; lowpass = undefined;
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
      if (signalEnd && activityStarted && socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ realtimeInput: { activityEnd: {} } }));
        activityStarted = false;
        if (popup.speaking||popup.jarvis) responseTimeout = setTimeout(() => fail("No Live audio response within 20 seconds. Please restart the voice session."), 20000);
      }
    }
    function finishIfDrained() {
      if (current() && turnComplete && !playing.size && ready) {
        setAwaitingReply(false);
        setSpeaking(false);
        if (!popup.speaking&&!popup.jarvis) setState("idle");
        resumeTurn.current = nextQuestion;
        if (popup.speaking||popup.jarvis) void nextQuestion();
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
      clearTimeout(responseTimeout);
      ready = false;
      inputEnded = true;
      releaseCapture();
      clearAudio();
      socket?.close();
      if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
    };
    function fail(message: string) {
      if (!current()) return;
      console.warn("[popup-live]", message);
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
        const stream = await navigator.mediaDevices.getUserMedia({ audio: cleanMicConstraints });
        if (!current()) { stream.getTracks().forEach(t => t.stop()); return; }
        registerMic(stream);
        inputEnded = false; turnComplete = false; voiced = false; gate = createSpeechGate(); quietMs = 0; capturedMs = 0; sentAudioMs = 0; questionEnd = 0; firstAudio = false; activityStarted = false; preRoll = []; pendingQuiet = []; jarvisSpeechMs=0;jarvisQuietMs=0;jarvisAudioFrames=0;jarvisStats=undefined;
        setTokens(null);
        setMuted(false); muteRef.current = false;
        setUsage(old => ({ setupChars: old.setupChars, retrieval: old.retrieval ? { ...old.retrieval, turnCalls: 0, turnChars: 0 } : undefined }));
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
        if(popup.jarvis&&performance.now()-lastLevel.current>80){lastLevel.current=performance.now();setLevel(Math.min(1,Math.sqrt(samples.reduce((s,v)=>s+v*v,0)/samples.length)*5));}
        const ms = samples.length / e.inputBuffer.sampleRate * 1000;
        capturedMs += ms;
        const detected = gate.push(samples, ms, e.inputBuffer.sampleRate);
        voiced = detected.heard;
        quietMs = detected.quietMs;
        if(popup.jarvis){
          // Short greetings and quieter microphones may never pass the classroom gate.
          const audible=detected.rms>=0.006;
          jarvisSpeechMs=audible?jarvisSpeechMs+ms:Math.max(0,jarvisSpeechMs-ms);
          jarvisQuietMs=audible?0:jarvisQuietMs+ms;
          voiced=activityStarted||detected.heard||jarvisSpeechMs>=100;
          quietMs=jarvisQuietMs;
        }
        const frame = JSON.stringify({ realtimeInput: { audio: { mimeType: "audio/pcm;rate=16000", data: encodePcm(samples, e.inputBuffer.sampleRate) } } });
        if (!activityStarted) {
          preRoll.push(frame);
          while (preRoll.length > Math.ceil(600 / ms)) preRoll.shift();
          if (voiced) {
            socket.send(JSON.stringify({ realtimeInput: { activityStart: {} } }));
            activityStarted = true;
            for (const buffered of preRoll) socket.send(buffered);
            sentAudioMs += preRoll.length * ms;
            preRoll = [];
          }
        } else if (quietMs > 500) {
          // Hold the quiet tail locally. If speech resumes, send it in order so mid-sentence pauses remain intact.
          pendingQuiet.push({ frame, ms });
        } else {
          for (const quiet of pendingQuiet) { socket.send(quiet.frame); sentAudioMs += quiet.ms; }
          pendingQuiet = [];
          socket.send(frame);
          sentAudioMs += ms;
        }
        if (voiced && (quietMs >= (popup.jarvis?1100:1800) || (popup.jarvis?sentAudioMs>=45000:capturedMs >= 45000))) {
          pendingQuiet = [];
          finishInput(true);
        }
        else if (!voiced && capturedMs >= 20000 && !popup.speaking && !popup.jarvis) stop();
      };
      highpass = ctx.createBiquadFilter(); highpass.type = "highpass"; highpass.frequency.value = 90;
      lowpass = ctx.createBiquadFilter(); lowpass.type = "lowpass"; lowpass.frequency.value = 7600;
      input.connect(highpass); highpass.connect(lowpass); lowpass.connect(processor);
      processor.connect(silent);
      silent.connect(ctx.destination);
      setUploading(true);
      setState("live");
    }
    try {
      ctx = new AudioContext();
      await ctx.resume();
      if (!current()) return;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: cleanMicConstraints });
      if (!current()) { stream.getTracks().forEach(t => t.stop()); return; }
      registerMic(stream);
      socket = new PopupCloudTransport(popup);
      timeout = setTimeout(() => fail("Live connection timed out."), 25000);
      socket.onopen = () => {
        if (current() && socket) setUsage({ setupChars: socket.setupChars });
      };
      socket.onerror = () => { /* close event supplies provider code and reason */ };
      socket.onclose = e => {
        const reason = e.reason.replace(/auth_tokens\/[\w-]+|AIza[\w-]+/g, "[redacted]").slice(0, 240);
        fail("Live session closed during " + (ready ? "audio streaming" : "setup") + " (code " + e.code + ")" + (reason ? ": " + reason : ". No provider reason supplied.") + " Start a new session to retry.");
      };
      socket.onmessage = event => {
        if (!current() || !ctx || !socket) return;
        try {
          const message = JSON.parse(event.data) as LiveMessage;
          if(popup.classroom && message.classroomDrawing){const board=followupSchema.safeParse(message.classroomDrawing);if(board.success)drawingRef.current?.(board.data);}
          if(popup.jarvis&&message.jarvisTurnStats)jarvisStats=message.jarvisTurnStats;
          if(popup.jarvis&&message.jarvisRetry){clearTimeout(responseTimeout);setAwaitingReply(true);responseTimeout=setTimeout(()=>fail("JARVIS audio recovery timed out. Input transcript characters: "+message.jarvisRetry!.inputChars),25000);}
          if(popup.jarvis&&message.jarvisAudioProposal)audioProposalRef.current?.(message.jarvisAudioProposal);
          if(popup.jarvis&&message.jarvisProposal)proposalRef.current?.(message.jarvisProposal);
          if (message.relayRetrieval) setUsage(old => ({ ...old, retrieval: message.relayRetrieval }));
          if (message.speakingReady && typeof message.durationMs === "number") setSessionSeconds(Math.ceil(message.durationMs / 1000));
          if (message.setupComplete && !ready) {
            ready = true;
            clearTimeout(timeout);
            timeout = setTimeout(() => { if (current()) stop(); }, 4 * 60000);
            if (popup.speaking) {
              inputEnded = true; questionEnd = performance.now(); releaseCapture(); setState("live"); setAwaitingReply(true);
              responseTimeout = setTimeout(() => fail("No opening Live audio received. Try the backup model."), 20000);
            } else beginCapture();
          }
          const inputText = message.serverContent?.inputTranscription?.text;
          const outputText = message.serverContent?.outputTranscription?.text;
          if (popup.speaking) { if (inputText) studentText += inputText; if (outputText) assistantText += outputText; }
          if (inputText || outputText) setUsage(old => ({ ...old,
            inputTranscript: inputText ? ((old.inputTranscript ?? "") + inputText).slice(-8000) : old.inputTranscript,
            outputTranscript: outputText ? ((old.outputTranscript ?? "") + outputText).slice(-8000) : old.outputTranscript,
          }));
          if (message.serverContent?.interrupted) clearAudio();
          for (const part of message.serverContent?.modelTurn?.parts ?? []) {
            const audio = part.inlineData;
            if (!audio?.data || !audio.mimeType?.startsWith("audio/pcm")) continue;
            // Only play model audio after our explicit end-of-question signal.
            if (!inputEnded || activityStarted) continue;
            if (!firstAudio) { firstAudio = true; const elapsed = Math.round(performance.now() - questionEnd); setUsage(old => ({ ...old, firstAudioMs: elapsed })); }
            const raw = atob(audio.data);
            if (raw.length < 2 || raw.length % 2) continue;
            const rate = Number(/rate=(\d+)/.exec(audio.mimeType)?.[1] ?? 24000);
            if (rate < 8000 || rate > 48000) continue;
            const buffer = ctx.createBuffer(1, raw.length / 2, rate);
            const samples = buffer.getChannelData(0);
            for (let i = 0; i < samples.length; i++) {
              const v = raw.charCodeAt(2*i) | (raw.charCodeAt(2*i+1) << 8);
              samples[i] = (v >= 32768 ? v - 65536 : v) / 32768;
            }
            if ((popup.speaking||popup.jarvis) && !samples.some(v => Math.abs(v) > 0.0001)) continue;
            if(popup.jarvis)jarvisAudioFrames++;
            clearTimeout(responseTimeout);
            const source = ctx.createBufferSource();
            source.buffer = buffer;
            source.connect(ctx.destination);
            playing.add(source);
            if(popup.jarvis){const rms=Math.sqrt(samples.reduce((s,v)=>s+v*v,0)/samples.length);setLevel(Math.min(1,rms*4));}
            source.onended = () => { playing.delete(source); source.disconnect(); finishIfDrained(); };
            setAwaitingReply(false);
            setSpeaking(true);
            next = Math.max(next, ctx.currentTime + 0.03);
            source.start(next);
            next += buffer.duration;
          }
          const meta = message.usageMetadata;
          if (typeof meta?.totalTokenCount === "number") setTokens(meta.totalTokenCount);
          if (meta) setUsage(old => ({ ...old, input: meta.promptTokenCount ?? old.input, output: meta.responseTokenCount ?? old.output, cached: meta.cachedContentTokenCount ?? old.cached, toolPrompt: meta.toolUsePromptTokenCount ?? old.toolPrompt, audio: meta.promptTokensDetails?.find(x => x.modality === "AUDIO")?.tokenCount ?? old.audio }));
          if (message.serverContent?.turnComplete) { if(popup.jarvis){if(!inputEnded)return;clearTimeout(responseTimeout);if(!jarvisAudioFrames){fail("JARVIS audio recovery unsuccessful. Input transcript chars: "+(jarvisStats?.inputChars??"unknown")+"; output transcript chars: "+(jarvisStats?.outputChars??"unknown")+"; provider audio frames: "+(jarvisStats?.audioFrames??"unknown")+". Restart the voice session.");return;}} if (popup.speaking) { clearTimeout(responseTimeout); if (!firstAudio) { fail("Live model returned no audio. Try the backup model."); return; } const lines: {role:"student"|"ai";text:string}[] = []; if (studentText.trim()) lines.push({role:"student",text:studentText.trim()}); if (assistantText.trim()) lines.push({role:"ai",text:assistantText.trim()}); setHistory(old=>[...old,...lines]); studentText=""; assistantText=""; } finishInput(false); turnComplete = true; finishIfDrained(); }
          if (message.goAway && current()) fail("Google requested the session to end. Start again to continue.");
        } catch { fail("Unable to process Live audio response."); }
      };
    } catch (e) {
      fail(e instanceof Error ? e.message : "Live session failed.");
    }
  }

  return { state, level, speaking, awaitingReply, sessionSeconds, history, micTracks, uploading, muted, error, tokens, usage, start, stop, toggleMute: () => { muteRef.current = !muteRef.current; setMuted(muteRef.current); } };
}
