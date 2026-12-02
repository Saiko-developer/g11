import { grade12GrammarPlayback } from "@/lib/permanent-audio/grade12-grammar-playback.server";
import { withAiCredit } from "@/lib/ai-credit.server";
import { validateGrade11Speaking } from "@/lib/grade11SpeakingSessions.server";
import { grade11GrammarAudio } from "@/lib/grade11GrammarAudioCache.server";
import { generateSpeech } from "@/lib/ttsGenerate.server";
import { requireUser, untrusted, cleanLine } from "@/lib/api-guard.server";
import { createFileRoute } from "@tanstack/react-router";

type TtsBody = {
  grade12Grammar?: { lessonId: string; index: number };
  grade11SpeakingSession?: string;
  grade11SpeakingUnit?: number;
  lessonCache?: string;
  text?: string;
  voice?: string;
  speed?: number;
  provider?: "openai";
};

/**
 * Voice pipeline for Sayar Owl.
 *
 * Primary: Google Gemini TTS through the Lovable AI Gateway — it reads
 * Burmese (Pyidaungsu Unicode) naturally, which ElevenLabs/OpenAI voices do not.
 * Direct Gemini on the owner’s key handles gateway failures, including explicit
 * OpenAI voice requests. Gemini-only classroom narration never switches to OpenAI.
 */

export const Route = createFileRoute("/api/tts")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authed = await requireUser(request, { enforceAccountStatus: true });
        if (authed instanceof Response) return authed;
        const {
          text,
          voice,
          speed,
          provider,
          lessonCache,
          grade11SpeakingSession,
          grade12Grammar,
          grade11SpeakingUnit,
        } = (await request.json()) as TtsBody;
        if (grade12Grammar !== undefined) {
          if (
            !grade12Grammar ||
            typeof grade12Grammar.lessonId !== "string" ||
            !/^grade12-unit(?:[1-9]|1[0-2])-[a-z0-9-]{1,80}$/.test(grade12Grammar.lessonId) ||
            !Number.isInteger(grade12Grammar.index) ||
            grade12Grammar.index < 0
          )
            return new Response("Invalid grammar clip", { status: 400 });
          return grade12GrammarPlayback(request, authed.userId, grade12Grammar);
        }
        if (!text || typeof text !== "string") {
          return new Response("text is required", { status: 400 });
        }

        if (grade11SpeakingSession !== undefined) {
          const access = await validateGrade11Speaking(
            request,
            grade11SpeakingSession,
            Number(grade11SpeakingUnit),
          );
          if (access instanceof Response) return access;
        }
        const generate = () =>
          withAiCredit(request, "speech", () =>
            generateSpeech({ text, voice, speed, provider, signal: request.signal }),
          );
        return lessonCache === "grade11-unit1" || lessonCache === "grade11-grammar"
          ? grade11GrammarAudio(request, { text, voice, speed, provider }, generate)
          : generate();
      },
    },
  },
});
