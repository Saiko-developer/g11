import { createFileRoute } from "@tanstack/react-router";

async function handleAudioManager(request: Request, method: "GET" | "POST") {
  try {
    const { audioManagerGet, audioManagerPost } = await import("@/lib/permanent-audio/admin.server");
    return await (method === "GET" ? audioManagerGet(request) : audioManagerPost(request));
  } catch (error) {
    console.error("Audio Manager request failed", error);
    return Response.json(
      { error: "Audio Manager had a server error. Refresh the queue to check its current state before retrying." },
      { status: 500 },
    );
  }
}

export const Route = createFileRoute("/api/audio-manager")({
  server: {
    handlers: {
      GET: ({ request }) => handleAudioManager(request, "GET"),
      POST: ({ request }) => handleAudioManager(request, "POST"),
    },
  },
});
