import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const createLivePilotToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ voice: z.enum(["Sadaltager", "Varo", "Bodi"]) }).parse)
  .handler(async ({ context, data }) => {
    const { assertActiveAdmin } = await import("./admin-account-service.server");
    await assertActiveAdmin(context.supabase);
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key) throw new Error("GEMINI_API_KEY is not configured.");
    const model = "models/gemini-4-live";
    const now = Date.now();
    const setup = {
      model,
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: data.voice } } },
      },
      systemInstruction: { parts: [{ text: "You are Saya Owl, a friendly Burmese male English teacher. Explain in Burmese and English naturally, at normal speed. Answer the question directly and allow interruptions. Do not request personal information. This is an admin voice quality test, not a textbook-grounded lesson." }] },
    };
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/auth_tokens", {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        uses: 1,
        expireTime: new Date(now + 5 * 60000).toISOString(),
        newSessionExpireTime: new Date(now + 60000).toISOString(),
        liveConnectConstraints: {
          model,
          config: {
            responseModalities: setup.generationConfig.responseModalities,
            speechConfig: setup.generationConfig.speechConfig,
            systemInstruction: setup.systemInstruction,
          },
        },
      }),
    }).catch(() => null);
    if (!res?.ok) throw new Error("Google Live token request failed (HTTP " + (res?.status ?? "network") + "). Check model access, region and quota.");
    const token = await res.json() as { name?: string };
    if (!token.name?.startsWith("auth_tokens/")) throw new Error("Invalid Google Live token response.");
    return { token: token.name, setup };
  });
