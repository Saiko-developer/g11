import { supabase } from "@/integrations/supabase/client";

let installed = false;

/** Speech reads that are safe to resend when the preview refused them before the handler ran. */
const PREVIEW_RETRY_PATHS = new Set(["/api/tts", "/api/transcribe"]);
const PREVIEW_REFUSAL = /Dev server returned 50[23] for POST \/api\/[\w-]+ before the app handler ran\./u;

function abortableDelay(ms: number, signal?: AbortSignal | null) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, ms);
    const abort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener("abort", abort, { once: true });
  });
}

/** Resends a speech request at most twice when the preview bridge refused it before the app ran. */
export async function withPreviewRetry(
  send: () => Promise<Response>,
  signal?: AbortSignal | null,
): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const response = await send();
    if (attempt >= 2) return response;
    // Another request is already preparing this exact cached clip: wait and join it.
    if (response.status === 429 && response.headers.get("X-Grade11-Audio-Cache") === "busy") {
      await response.body?.cancel().catch(() => undefined);
      const wait = Number(response.headers.get("Retry-After")) || 5;
      await abortableDelay(Math.min(10, Math.max(2, wait)) * 1000, signal);
      continue;
    }
    if (response.status !== 502 && response.status !== 503) return response;
    const diagnostic = await response.clone().text().catch(() => "");
    if (!PREVIEW_REFUSAL.test(diagnostic)) return response;
    await response.body?.cancel().catch(() => undefined);
    await abortableDelay((attempt + 1) * 2000, signal);
  }
}

/** Attaches the signed-in user's bearer token to same-origin /api/* calls that don't set one. */
export function installApiAuthFetch() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const original = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    try {
      const url = new URL(typeof input === "string" || input instanceof URL ? input.toString() : input.url, window.location.origin);
      if (url.origin === window.location.origin && url.pathname.startsWith("/api/")) {
        const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
        if (!headers.has("authorization")) {
          const token = (await supabase.auth.getSession()).data.session?.access_token;
          if (token) headers.set("authorization", `Bearer ${token}`);
        }
        const request = { ...init, headers };
        // Only replayable bodies (strings, forms); a Request object or stream cannot be resent.
        const replayable = !(input instanceof Request) && !(init?.body instanceof ReadableStream);
        return replayable && PREVIEW_RETRY_PATHS.has(url.pathname)
          ? withPreviewRetry(() => original(input, request), init?.signal)
          : original(input, request);
      }
    } catch {
      /* fall through */
    }
    return original(input, init);
  };
}
