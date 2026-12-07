import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { assertActiveAdmin } from "@/lib/admin-account-service.server";
import { requireUser } from "@/lib/api-guard.server";
import { tutorVoiceAction, tutorVoiceRequest } from "@/lib/tutor/voice.server";

const payload = z.object({
  token: z.string().max(6500),
  action: z.enum([
    "audio",
    "cancel",
    "first_play",
    "brain_ready",
    "response_ready",
    "playback_complete",
    "interruption",
  ]),
  resume: z.boolean().optional(),
  elapsed: z.number().int().min(0).max(7200000).optional(),
});

export const Route = createFileRoute("/api/tutor-voice")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const user = await requireUser(request, {
          reportServiceErrors: true,
          enforceAccountStatus: true,
        });
        if (user instanceof Response) return user;
        const input = payload.safeParse(await request.json().catch(() => null));
        if (!input.success)
          return Response.json({ error: "Invalid voice request" }, { status: 400 });
        const { action, token, elapsed, resume } = input.data;
        try {
          let livePilot = false;
          let pilotReason = process.env.TUTOR_LIVE_NARRATION === "false" ? "pilot_disabled" : !process.env.GEMINI_API_KEY?.trim() ? "missing_key" : "admin_check_unavailable";
          if (action === "audio" && process.env.TUTOR_LIVE_NARRATION !== "false" && process.env.GEMINI_API_KEY && process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY) {
            try {
              const db = createClient<Database>(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { global: { headers: { Authorization: request.headers.get("authorization") ?? "" } }, auth: { persistSession: false, autoRefreshToken: false } });
              await assertActiveAdmin(db);
              livePilot = true;
              pilotReason = "admin_pilot";
            } catch { pilotReason = "admin_check_failed_or_not_admin"; }
          }
          return action === "audio"
            ? await tutorVoiceRequest(user.userId, token, resume, livePilot, pilotReason)
            : await tutorVoiceAction(user.userId, token, action, elapsed);
        } catch {
          return Response.json({ state: "unavailable" }, { status: 503 });
        }
      },
    },
  },
});
