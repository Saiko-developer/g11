import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const createLivePilotToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ voice: z.enum(["Sadaltager", "Varo", "Bodi"]), popup: z.object({ grade: z.union([z.literal(10), z.literal(11), z.literal(12)]), lesson: z.string().max(40000), section: z.string().max(16000) }).optional() }).parse)
  .handler(async ({ context, data }) => {
    const { assertActiveAdmin } = await import("./admin-account-service.server");
    await assertActiveAdmin(context.supabase);
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key) throw new Error("GEMINI_API_KEY is not configured.");
    const model = "models/gemini-4-live";
    const now = Date.now();
    const popupPrompt = data.popup ? (await import("./popup-live-prompt.server")).popupLivePrompt(data.popup.grade, data.popup.lesson, data.popup.section) : null;
    const setup = {
      model,
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: data.voice } } },
      },
      systemInstruction: { parts: [{ text: popupPrompt ?? "You are Saya Owl, a friendly Burmese male English teacher. Explain in Burmese and English naturally, at normal speed. Answer the question directly and allow interruptions. Do not request personal information. This is an admin voice quality test, not a textbook-grounded lesson." }] },
    };
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/auth_tokens", {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        uses: 1,
        expireTime: new Date(now + 5 * 60000).toISOString(),
        newSessionExpireTime: new Date(now + 60000).toISOString(),
        // Minimal REST token request; only an authenticated active admin can mint it.
      }),
    }).catch(() => null);
    if (!res?.ok) {
      const body = await res?.json().catch(() => null) as { error?: { message?: string; status?: string } } | null | undefined;
      const reason = (body?.error?.message ?? body?.error?.status ?? "No provider detail")
        .split(key).join("[redacted]")
        .replace(/AIza[\w-]+|auth_tokens\/[\w-]+|https?:\/\/[^\s]+/g, "[redacted]")
        .slice(0, 400);
      throw new Error("Google Live token request failed (HTTP " + (res?.status ?? "network") + "): " + reason);
    }
    const token = await res.json() as { name?: string };
    if (!token.name?.startsWith("auth_tokens/")) throw new Error("Invalid Google Live token response.");
    return { token: token.name, setup };
  });
