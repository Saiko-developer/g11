import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { grade12Skills } from "@/data/grade12/syllabus";

export const pilotIdentity = z
  .object({
    unit: z.number().int().min(1).max(12),
    skill: z.enum(grade12Skills),
    clip: z.string().regex(/^[\w:-]{1,200}$/),
    hash: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();

export const narrationHash = (text: string) =>
  createHash("sha256").update(text, "utf8").digest("hex");
export function configuredPilot() {
  if (process.env.OWL_WHITEBOARD_PILOT !== "true") return null;
  const parsed = pilotIdentity.safeParse({
    unit: Number(process.env.OWL_WHITEBOARD_PILOT_UNIT),
    skill: process.env.OWL_WHITEBOARD_PILOT_SECTION,
    clip: process.env.OWL_WHITEBOARD_PILOT_CLIP,
    hash: process.env.OWL_WHITEBOARD_PILOT_HASH,
  });
  if (!parsed.success || (parsed.data.unit === 1 && parsed.data.skill === "reading")) return null;
  return parsed.data;
}

export function pilotAuthorized(request: Request, secret: string | undefined) {
  if (!secret || !/^[A-Za-z0-9_-]{43,128}$/.test(secret)) return false;
  return timingSafeEqual(
    Buffer.from(narrationHash(request.headers.get("authorization") ?? ""), "hex"),
    Buffer.from(narrationHash("Bearer " + secret), "hex"),
  );
}

export function pilotEndpoint(origin: string | undefined, path: string) {
  if (!origin) return null;
  try {
    const url = new URL(origin);
    if (url.protocol !== "https:" || origin !== url.origin) return null;
    return new URL(path, url.origin);
  } catch {
    return null;
  }
}

export function pilotReply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
