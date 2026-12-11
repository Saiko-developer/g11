import { grade12BoardSection } from "./grade12-board.server";
import { audioDb } from "../permanent-audio/store.server";
import {
  configuredPilot,
  narrationHash,
  pilotAuthorized,
  pilotReply,
} from "./whiteboard-pilot-config.server";

export async function academyWhiteboardPilotSource(request: Request) {
  const pilot = configuredPilot();
  if (!pilot) return pilotReply({ error: "Pilot unavailable" }, 404);
  if (request.method !== "GET") return pilotReply({ error: "Method unavailable" }, 405);
  if (!pilotAuthorized(request, process.env.OWL_WHITEBOARD_PILOT_SOURCE_TOKEN))
    return pilotReply({ error: "Unauthorized" }, 401);
  try {
    const published = await grade12BoardSection(pilot.unit, pilot.skill);
    const candidate = published.find((entry) => entry.id === pilot.clip);
    if (
      !candidate ||
      candidate.support ||
      candidate.narrationHash !== pilot.hash ||
      narrationHash(candidate.text) !== pilot.hash ||
      !candidate.text.trim() ||
      candidate.text.length > 20000 ||
      published.some((entry) => !entry.version || (entry !== candidate && !entry.support))
    )
      return pilotReply({ error: "Clip is not the only missing board in a playable section" }, 409);
    const review = (await grade12BoardSection(pilot.unit, pilot.skill, true)).find(
      (entry) => entry.id === pilot.clip,
    );
    if (
      !review?.registered ||
      review.narrationHash !== pilot.hash ||
      review.text !== candidate.text ||
      review.support ||
      review.preparedDraft ||
      review.preparedDraftOutdated ||
      review.generatedDraft
    )
      return pilotReply(
        { error: "Clip has support, a draft, or different narration in review" },
        409,
      );
    const { data, error } = await audioDb()
      .from("lesson_mp3_catalog")
      .select("lesson_id,segment_id,segment_order,script_hash,script_version")
      .eq("id", pilot.clip)
      .eq("grade", 12)
      .eq("unit", pilot.unit)
      .eq("section", pilot.skill)
      .eq("removed_from_lesson", false)
      .maybeSingle();
    if (error) return pilotReply({ error: "Academy source unavailable" }, 503);
    if (!data) return pilotReply({ error: "Clip no longer registered" }, 409);
    return pilotReply({ ...pilot, ...data, narration: candidate.text });
  } catch {
    return pilotReply({ error: "Academy source unavailable" }, 503);
  }
}
