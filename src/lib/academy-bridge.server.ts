import { pilotAuthorized, pilotEndpoint } from "./classroom/whiteboard-pilot-config.server";

export const bridgeEnabled = () => process.env.OWL_ACADEMY_BRIDGE === "true";
export const academyAuthorized = (request: Request) =>
  bridgeEnabled() && pilotAuthorized(request, process.env.OWL_WHITEBOARD_PILOT_READ_TOKEN);
export const studioAuthorized = (request: Request) =>
  bridgeEnabled() && pilotAuthorized(request, process.env.OWL_WHITEBOARD_PILOT_SOURCE_TOKEN);

export async function bridgePost(
  direction: "academy" | "studio",
  path: string,
  body: unknown,
  timeout: number,
  signal?: AbortSignal,
) {
  if (!bridgeEnabled()) return null;
  const endpoint = pilotEndpoint(
    direction === "academy"
      ? process.env.OWL_WHITEBOARD_PILOT_ACADEMY_ORIGIN
      : process.env.OWL_WHITEBOARD_PILOT_STUDIO_ORIGIN,
    path,
  );
  const token =
    direction === "academy"
      ? process.env.OWL_WHITEBOARD_PILOT_SOURCE_TOKEN
      : process.env.OWL_WHITEBOARD_PILOT_READ_TOKEN;
  if (!endpoint || !token || !/^[A-Za-z0-9_-]{43,128}$/.test(token)) return null;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.any([AbortSignal.timeout(timeout), ...(signal ? [signal] : [])]),
    });
    return response.ok ? await bridgeBody(response, 4 * 1024 * 1024) : null;
  } catch {
    return null;
  }
}

export async function bridgeBody(message: Request | Response, limit: number): Promise<unknown> {
  const reader = message.body?.getReader();
  if (!reader || Number(message.headers.get("content-length")) > limit)
    throw Error("Invalid body size");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0,
    text = "";
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.byteLength;
      if (bytes > limit) throw Error("Invalid body size");
      text += decoder.decode(next.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
