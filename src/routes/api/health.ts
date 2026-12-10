import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => {
        const headers = { "Cache-Control": "no-store" };
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { error } = await supabaseAdmin
            .from("exam_uploads")
            .select("id", { head: true })
            .limit(1)
            .abortSignal(AbortSignal.timeout(5000));
          if (!error) return Response.json({ status: "ok" }, { headers });
        } catch {
          // Health responses contain no credentials, endpoint details, or database errors.
        }
        return Response.json({ status: "unavailable" }, { status: 503, headers });
      },
    },
  },
});
