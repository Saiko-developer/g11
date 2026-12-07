import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { assertActiveAdmin } from "./admin-account-service.server";

async function verifyAdmin(token: string) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Unavailable");
  const db = createClient<Database>(url, key, {
    global: { headers: { Authorization: "Bearer " + token } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.auth.getClaims(token);
  if (error || !data?.claims?.sub) throw new Error("Unauthorized");
  await assertActiveAdmin(db);
}

/** Non-provider diagnostic: verify the actual deployed server entry and streaming response. */
export async function cloudHttpProbe(request: Request): Promise<Response> {
  const headers = { "Cache-Control": "no-store", "Content-Type": "application/json" };
  if (request.method !== "GET") return new Response(null, { status: 405, headers });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return new Response(null, { status: 403, headers });
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token || token.length > 8192 || token.split(".").length !== 3) return new Response(null, { status: 401, headers });
  try { await verifyAdmin(token); } catch { return new Response(null, { status: 403, headers }); }
  const capabilities = {
    diagnostic: "cloud-http-v2",
    websocketPair: typeof (globalThis as unknown as { WebSocketPair?: unknown }).WebSocketPair === "function",
    websocketConstructor: typeof WebSocket === "function",
    readableStream: typeof ReadableStream === "function",
    fetch: typeof fetch === "function",
  };
  if (new URL(request.url).searchParams.get("stream") !== "1") return new Response(JSON.stringify(capabilities), { headers });
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;
  let count = 0;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const emit = () => {
        controller.enqueue(encoder.encode(JSON.stringify({ sequence: ++count, elapsed: (count - 1) * 750 }) + "\n"));
        if (count === 3) { clearInterval(timer); controller.close(); }
      };
      emit();
      timer = setInterval(emit, 750);
    },
    cancel() { clearInterval(timer); },
  });
  return new Response(stream, { headers: { ...headers, "Content-Type": "application/x-ndjson", "X-Content-Type-Options": "nosniff" } });
}

type Pair = { 0: WebSocket; 1: WebSocket & { accept(): void } };
type PairConstructor = new () => Pair;

/** Fixed, bounded diagnostic only. No upstream connections, microphone or arbitrary proxy. */
export function cloudWebSocketProbe(request: Request): Response {
  const origin = request.headers.get("origin");
  if (origin !== new URL(request.url).origin) return new Response("Forbidden", { status: 403 });
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return new Response("WebSocket upgrade required", { status: 426 });
  }
  const Pair = (globalThis as unknown as { WebSocketPair?: PairConstructor }).WebSocketPair;
  if (!Pair) return new Response("WebSocketPair unavailable in this runtime", { status: 501 });
  const pair = new Pair();
  const client = pair[0];
  const server = pair[1];
  server.accept();
  let phase: "auth" | "verifying" | "ready" | "closed" = "auth";
  let count = 0;
  const timer = setTimeout(() => close(1000, "Diagnostic expired"), 20000);
  function close(code: number, reason: string) {
    phase = "closed";
    clearTimeout(timer);
    try { server.close(code, reason); } catch { /* already closed */ }
  }
  server.addEventListener("close", () => { phase = "closed"; clearTimeout(timer); });
  server.addEventListener("error", () => close(1011, "Diagnostic failed"));
  server.addEventListener("message", async event => {
    if (typeof event.data !== "string" || event.data.length > 8192) {
      close(1008, "Invalid diagnostic frame"); return;
    }
    if (phase === "auth") {
      phase = "verifying";
      try {
        const frame = JSON.parse(event.data) as { token?: unknown };
        if (typeof frame.token !== "string" || frame.token.split(".").length !== 3) throw new Error("Unauthorized");
        await verifyAdmin(frame.token);
        if ((phase as string) !== "verifying") return;
        phase = "ready";
        server.send("ready");
      } catch { close(1008, "Admin authorization failed"); }
      return;
    }
    if (phase !== "ready" || event.data !== "ping" || ++count > 3) {
      close(1008, "Invalid diagnostic sequence"); return;
    }
    server.send("pong");
    if (count === 3) close(1000, "Diagnostic complete");
  });
  return new Response(null, { status: 101, webSocket: client } as ResponseInit & { webSocket: WebSocket });
}
