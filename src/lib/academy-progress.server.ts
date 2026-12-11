import { z } from "zod";
import { grade12Skills } from "@/data/grade12/syllabus";
import { bridgeBody, bridgeEnabled, studioAuthorized } from "./academy-bridge.server";
import { grade12BoardSection } from "./classroom/grade12-board.server";
import { pilotReply } from "./classroom/whiteboard-pilot-config.server";

// Leave time for the Academy response to reach Studio before its 8-second bridge deadline.
const ACADEMY_PROGRESS_READ_TIMEOUT_MS = 7000;

const scope = z
  .object({
    grade: z.literal(12),
    unit: z.number().int().min(1).max(12),
    section: z.enum(grade12Skills),
  })
  .strict();

export async function academyProgress(request: Request) {
  if (!studioAuthorized(request)) {
    if (request.headers.has("authorization")) {
      const configured = /^[A-Za-z0-9_-]{43,128}$/.test(
        process.env.OWL_WHITEBOARD_PILOT_SOURCE_TOKEN ?? "",
      );
      console.warn(
        "[academy-progress]",
        !bridgeEnabled()
          ? "bridge disabled"
          : !configured
            ? "source token missing or malformed"
            : "source token mismatch",
      );
    }
    return pilotReply({ error: "Unauthorized" }, 401);
  }
  if (request.method !== "POST") return pilotReply({ error: "Method unavailable" }, 405);
  let selected: z.infer<typeof scope>;
  try {
    selected = scope.parse(await bridgeBody(request, 4096));
  } catch {
    return pilotReply({ error: "Invalid Academy scope" }, 400);
  }
  try {
    const { unit, section } = selected;
    const split = unit === 1 && section === "reading";
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(ACADEMY_PROGRESS_READ_TIMEOUT_MS)]);
    const entries = await grade12BoardSection(unit, section, true, split, signal);
    const missing = entries.filter(
      (entry) =>
        entry.registered &&
        !entry.support &&
        !entry.generatedDraft &&
        !entry.preparedDraft &&
        !entry.preparedDraftOutdated,
    );
    return pilotReply({
      ...selected,
      source: "Academy Teacher Setup",
      checkedAt: new Date().toISOString(),
      layout: split ? "split-reading review" : "standard review",
      registered: entries.filter((entry) => entry.registered).length,
      audioMissingApproval: entries.filter((entry) => entry.registered && !entry.audioApproved)
        .length,
      boardApproved: entries.filter((entry) => entry.registered && entry.support).length,
      boardDraft: entries.filter(
        (entry) =>
          entry.registered &&
          !entry.support &&
          (entry.generatedDraft || entry.preparedDraft || entry.preparedDraftOutdated),
      ).length,
      boardMissing: missing.length,
      missing: missing.slice(0, 12).map((entry) => ({ clip: entry.id, hash: entry.narrationHash })),
    });
  } catch {
    console.warn("[academy-progress]", "Teacher Setup read failed");
    return pilotReply({ error: "Academy review data unavailable" }, 503);
  }
}
