import { providerUnavailable } from "./ai-provider.server";
import { sanitizeForSpeech } from "./sanitizeSpeech";
import { geminiDirectSpeech } from "./gemini-direct.server";

// Sayar Owl uses a warm, clear, upbeat male voice everywhere.
const GEMINI_VOICES: Record<string, string> = {
  alloy: "Puck",
  sarah: "Puck",
  nova: "Puck",
  shimmer: "Puck",
  echo: "Charon",
  fable: "Puck",
  onyx: "Charon",
};

const DEFAULT_GEMINI_VOICE = "Puck";

function pcmToWav(pcm: Uint8Array, sampleRate = 24000): Uint8Array {
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const write = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + pcm.byteLength, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, pcm.byteLength, true);
  const out = new Uint8Array(44 + pcm.byteLength);
  out.set(new Uint8Array(header), 0);
  out.set(pcm, 44);
  return out;
}

export type SpeechInput = {
  text: string;
  voice?: string;
  speed?: number;
  provider?: "openai" | string;
  signal?: AbortSignal;
  fetcher?: typeof fetch;
};

/** Keep each caller's preferred voice; all callers can recover using the owner's Gemini key. */
export async function generateSpeech({
  text,
  voice,
  speed,
  provider,
  signal,
  fetcher = fetch,
}: SpeechInput): Promise<Response> {
  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  const clean = sanitizeForSpeech(text);
  if (!clean) return new Response("empty text", { status: 400 });
  const input = clean.slice(0, 3500);
  const safeSpeed = Math.min(1.3, Math.max(0.7, speed ?? 1));
  const geminiVoice = (voice && GEMINI_VOICES[voice.toLowerCase()]) || DEFAULT_GEMINI_VOICE;
  const cancelled = () => new Response("Speech preparation cancelled", { status: 499 });
  if (signal?.aborted) return cancelled();
  const wav = (pcm: Uint8Array) =>
    new Response(pcmToWav(pcm).slice().buffer as ArrayBuffer, {
      headers: {
        "Content-Type": "audio/wav",
        "Cache-Control": "no-store",
        "X-TTS-Provider": "gemini",
      },
    });
  const openAiSpeech = async (): Promise<Response | null> => {
    if (!openAiKey || signal?.aborted) return null;
    try {
      const timeout = AbortSignal.timeout(15000);
      const upstream = await fetcher("https://api.openai.com/v1/audio/speech", {
        method: "POST",
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        headers: { Authorization: `Bearer ${openAiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: process.env.OPENAI_TTS_MODEL?.trim() || "gpt-4o-mini-tts",
          input,
          voice: provider === "openai" && voice ? voice.toLowerCase() : "echo",
          response_format: "mp3",
          speed: safeSpeed,
        }),
      });
      if (!upstream.ok) {
        await upstream.body?.cancel();
        return null;
      }
      const bytes = await upstream.arrayBuffer();
      if (bytes.byteLength < 1024) return null;
      return new Response(bytes, {
        headers: {
          "Content-Type": "audio/mpeg",
          "Cache-Control": "no-store",
          "X-TTS-Provider": "openai",
        },
      });
    } catch {
      return null;
    }
  };

  if (provider === "openai") {
    const preferred = await openAiSpeech();
    if (preferred) return preferred;
  }
  const pcm = await geminiDirectSpeech(input, geminiVoice, fetcher, signal);
  if (signal?.aborted) return cancelled();
  if (pcm) return wav(pcm);
  if (provider !== "openai" && provider !== "gemini") {
    const alternate = await openAiSpeech();
    if (alternate) return alternate;
  }
  return signal?.aborted ? cancelled() : providerUnavailable();
}
