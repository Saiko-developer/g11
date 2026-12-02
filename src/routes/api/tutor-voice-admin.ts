import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { audioAdmin } from "@/lib/permanent-audio/admin.server";
import { rpc } from "@/lib/permanent-audio/store.server";
import { tutorControls } from "@/lib/tutor/voice.server";

const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), settings: tutorControls }),
  z.object({ action: z.literal("cancel") }),
]);

async function handle(request: Request) {
  const admin = await audioAdmin(request);
  if (admin instanceof Response) return admin;
  const configured = (process.env.TUTOR_VOX_SIGNING_KEY?.length ?? 0) >= 32;
  const input =
    request.method === "POST"
      ? command.safeParse(await request.json().catch(() => null))
      : undefined;
  if (input && !input.success)
    return Response.json({ error: "Invalid voice settings" }, { status: 400 });
  const action = input?.data;
  if (action?.action === "save" && action.settings.tutorEnabled && !configured) {
    return Response.json(
      { error: "Set TUTOR_VOX_SIGNING_KEY before enabling Tutor voice." },
      { status: 409 },
    );
  }
  try {
    const result = await rpc<object>("tutor_vox_admin", {
      p_settings: action?.action === "save" ? action.settings : null,
      p_cancel: action?.action === "cancel",
    });
    return Response.json(
      { ...result, configured },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return Response.json(
      {
        error: configured
          ? "Tutor voice needs migration 0033 and a working database connection."
          : "Tutor voice needs migration 0033 and the server-only TUTOR_VOX_SIGNING_KEY.",
      },
      { status: 503 },
    );
  }
}

export const Route = createFileRoute("/api/tutor-voice-admin")({
  server: {
    handlers: { GET: ({ request }) => handle(request), POST: ({ request }) => handle(request) },
  },
});
