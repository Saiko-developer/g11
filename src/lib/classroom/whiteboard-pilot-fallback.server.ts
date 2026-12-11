import { z } from "zod";
import { boardSupportSchema } from "./grade12-board";
import {
  configuredPilot,
  narrationHash,
  pilotEndpoint,
  pilotIdentity,
} from "./whiteboard-pilot-config.server";

type Entry = {
  id: string;
  text: string;
  narrationHash: string;
  support: z.infer<typeof boardSupportSchema> | null;
  version: unknown;
};

const responseSchema = pilotIdentity.extend({ support: boardSupportSchema }).strict();

export async function withStudioWhiteboard<T extends Entry>(
  unit: number,
  skill: string,
  entries: T[],
): Promise<T[]> {
  const pilot = configuredPilot();
  if (!pilot || pilot.unit !== unit || pilot.skill !== skill) return entries;
  const missing = entries.filter((entry) => !entry.support);
  const clip = missing[0];
  if (
    missing.length !== 1 ||
    !clip ||
    clip.id !== pilot.clip ||
    clip.narrationHash !== pilot.hash ||
    narrationHash(clip.text) !== pilot.hash ||
    entries.some((entry) => !entry.version)
  )
    return entries;
  const endpoint = pilotEndpoint(
    process.env.OWL_WHITEBOARD_PILOT_STUDIO_ORIGIN,
    "/api/whiteboard-pilot/approved",
  );
  const token = process.env.OWL_WHITEBOARD_PILOT_READ_TOKEN;
  if (!endpoint || !token || !/^[A-Za-z0-9_-]{43,128}$/.test(token)) return entries;
  endpoint.search = new URLSearchParams({ ...pilot, unit: String(unit) }).toString();
  try {
    const response = await fetch(endpoint, {
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
      headers: { Authorization: "Bearer " + token },
    });
    if (!response.ok) return entries;
    const parsed = responseSchema.safeParse(await response.json());
    if (
      !parsed.success ||
      parsed.data.unit !== unit ||
      parsed.data.skill !== skill ||
      parsed.data.clip !== pilot.clip ||
      parsed.data.hash !== pilot.hash
    )
      return entries;
    return entries.map((entry) =>
      entry === clip ? { ...entry, support: parsed.data.support } : entry,
    );
  } catch {
    return entries;
  }
}
