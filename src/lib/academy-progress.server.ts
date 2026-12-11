import { z } from "zod";
import { grade12Skills } from "@/data/grade12/syllabus";
import { bridgeBody, studioAuthorized } from "./academy-bridge.server";
import { grade12BoardSection } from "./classroom/grade12-board.server";
import { pilotReply } from "./classroom/whiteboard-pilot-config.server";

const scope = z
  .object({
    grade: z.literal(12),
    unit: z.number().int().min(1).max(12),
    section: z.enum(grade12Skills),
  })
  .strict();

export async function academyProgress(request: Request) {
  if (!studioAuthorized(request)) return pilotReply({ error: "Unauthorized" }, 401);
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
    const entries = await grade12BoardSection(unit, section, true, split);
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
    return pilotReply({ error: "Academy review data unavailable" }, 503);
  }
}
