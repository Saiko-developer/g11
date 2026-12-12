import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      if (new URL(request.url).pathname === "/api/classroom-clip-board")
        return await (await import("./lib/classroom/classroom-clip-board.server")).academyClipBoard(request);
      if (new URL(request.url).pathname === "/api/academy-bridge/audio-source")
        return await (await import("./lib/permanent-audio/studio-transfer.server")).academyAudioSource(request);
      if (new URL(request.url).pathname === "/api/academy-bridge/progress")
        return await (await import("./lib/academy-progress.server")).academyProgress(request);
      if (new URL(request.url).pathname === "/api/whiteboard-pilot/source") {
        const { academyWhiteboardPilotSource } = await import("./lib/classroom/whiteboard-pilot-source.server");
        return await academyWhiteboardPilotSource(request);
      }
      if (new URL(request.url).pathname === "/api/admin/cloud-websocket-probe") {
        const { cloudWebSocketProbe } = await import("./lib/cloud-websocket-probe.server");
        return cloudWebSocketProbe(request);
      }
      if (new URL(request.url).pathname === "/api/admin/cloud-http-probe") {
        const { cloudHttpProbe } = await import("./lib/cloud-websocket-probe.server");
        return await cloudHttpProbe(request);
      }
      if (new URL(request.url).pathname === "/api/popup-live-relay") {
        try {
          const { popupCloudRelay } = await import("./lib/popup-cloud-relay.server");
          return await popupCloudRelay(request);
        } catch (error) {
          console.error("[live-relay] unhandled", error instanceof Error ? error.name : "Unknown");
          return Response.json({ code: "RELAY_INTERNAL" }, { status: 500, headers: { "Cache-Control": "no-store" } });
        }
      }
      if (new URL(request.url).pathname === "/api/companion-live-relay") {
        try {
          const { companionLiveRelay } = await import("./lib/companion/live-relay.server");
          return await companionLiveRelay(request);
        } catch (error) {
          console.error("[companion-live] relay failure", error instanceof Error ? error.name : "Unknown");
          return new Response(JSON.stringify({code:"RELAY_INTERNAL"}), {status:500,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
        }
      }
      if (new URL(request.url).pathname === "/api/telegram-webhook" || new URL(request.url).pathname === "/api/telegram-account") {
        const bot = await import("./lib/companion/telegram.server");
        return await (new URL(request.url).pathname.endsWith("webhook") ? bot.telegramWebhook(request) : bot.telegramAccount(request));
      }
      if(new URL(request.url).pathname==="/api/study-plan"){
        if(new URL(request.url).searchParams.get("mode")==="ai")
          return (await import("./lib/past-papers/ai-study-plan.server")).aiStudyPlan(request);
const {studyPlanRequest}=await import("./lib/past-papers/study-plan-api.server");return await studyPlanRequest(request);}
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
