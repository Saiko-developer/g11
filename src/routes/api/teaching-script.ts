import { createFileRoute } from "@tanstack/react-router";
import { teachingScriptRequest } from "@/lib/classroom/teaching-script.server";

export const Route = createFileRoute("/api/teaching-script")({
  server: {
    handlers: {
      GET: ({ request }) => teachingScriptRequest(request),
      POST: ({ request }) => teachingScriptRequest(request),
    },
  },
});
