import { academyCatalogProgress, catalogScope } from "./academy-catalog-progress.server";
import { createHash } from "node:crypto";
import { audioDb } from "./permanent-audio/store.server";
import { z } from "zod";
import { grade12Skills } from "@/data/grade12/syllabus";
import { bridgeBody, bridgeEnabled, studioAuthorized } from "./academy-bridge.server";
import { grade12BoardSection } from "./classroom/grade12-board.server";
import { pilotReply } from "./classroom/whiteboard-pilot-config.server";

// Leave time for the Academy response to reach Studio before its 8-second bridge deadline.
const ACADEMY_PROGRESS_READ_TIMEOUT_MS = 7000;
const ACADEMY_AUDIO_READ_TIMEOUT_MS = 20000;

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
  let selected: z.infer<typeof scope> | z.infer<typeof catalogScope>;
  try {
    selected = z.union([catalogScope, scope]).parse(await bridgeBody(request, 4096));
  } catch {
    return pilotReply({ error: "Invalid Academy scope" }, 400);
  }
  try {
    const audioRequested = "version" in selected && selected.audioDetails === true;
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(
      audioRequested ? ACADEMY_AUDIO_READ_TIMEOUT_MS : ACADEMY_PROGRESS_READ_TIMEOUT_MS,
    )]);
    if ("version" in selected) {
      const { grade, unit, section, layout, clip } = selected;
      const split = layout !== "standard" && unit === 1 && section === "reading";
      const entries = grade === 12 && unit && section
        ? readEntries(unit,section,split,signal,clip) : null;
      const boardRead = entries?.then(rows=>summarizeBoards(rows,split)) ?? null;
      const audioRead = selected.audioDetails && entries
        ? entries.then(rows=>missingAudioDetails(rows,signal)) : null;
      // Scoped audio details use Teacher Setup and the affected versions only.
      // The aggregate catalog is a separate read and does not validate those details.
      const catalogRead = audioRequested && !selected.whiteboards
        ? Promise.resolve(null) : academyCatalogProgress(selected, signal);
      const boardOverview = selected.whiteboards && !(grade === 12 && unit && section) && (!grade || grade === 12)
        ? catalogRead.then(async catalog => {
            const groups = catalog?.groups;
            const scopes = (groups ?? []).filter(group => group.grade === 12 && grade12Skills.some(skill => skill === group.section))
              .sort((a,b) => a.unit-b.unit || a.section.localeCompare(b.section));
            const results = await Promise.allSettled(scopes.slice(0,6).map(({unit,section}) =>
              readBoards(unit,section as (typeof grade12Skills)[number],unit===1 && section==="reading",signal,clip)
                .then(counts=>({unit,section,...counts}))));
            return { totalSections:scopes.length,
              sections:results.flatMap(result=>result.status==="fulfilled"?[result.value]:[]) };
          })
        : null;
      const [catalog, boards, overview, audio] = await Promise.allSettled([catalogRead, boardRead, boardOverview, audioRead]);
      if (audioRequested && audio.status === "rejected")
        return pilotReply({ error: "Academy scoped audio evidence unavailable" }, 503);
      return pilotReply({
        scope: selected,
        checkedAt: new Date().toISOString(),
        catalog: catalog.status === "fulfilled" ? catalog.value : null,
        boards: boards.status === "fulfilled" ? boards.value : null,
        boardOverview: overview.status === "fulfilled" ? overview.value : null,
        ...(selected.audioDetails ? {audioDetails:audio.status==="fulfilled"?audio.value:null} : {}),
      }, catalog.status === "rejected" && (boards.status === "rejected" || !boards.value) ? 503 : 200);
    }
    const { unit, section } = selected;
    const boards = await readBoards(unit, section, unit === 1 && section === "reading", signal);
    return pilotReply({ ...selected, source: "Academy Teacher Setup", checkedAt: new Date().toISOString(), ...boards });
  } catch {
    console.warn("[academy-progress]", "Teacher Setup read failed");
    return pilotReply({ error: "Academy review data unavailable" }, 503);
  }
}

async function readBoards(unit: number, section: (typeof grade12Skills)[number], split: boolean, signal: AbortSignal, clip?: string) {
  return summarizeBoards(await readEntries(unit,section,split,signal,clip),split);
}

async function readEntries(unit:number,section:(typeof grade12Skills)[number],split:boolean,signal:AbortSignal,clip?:string) {
  return (await grade12BoardSection(unit,section,true,split,signal))
    .filter(entry=>entry.registered && (!clip || entry.id===clip));
}

type Entries = Awaited<ReturnType<typeof readEntries>>;
function summarizeBoards(entries:Entries,split:boolean) {
  const missing = entries.filter(entry =>
    !entry.support && !entry.generatedDraft && !entry.preparedDraft && !entry.preparedDraftOutdated);
  return {
    layout: split ? "split-reading review" : "standard review",
    registered: entries.length,
    audioMissingApproval: entries.filter(entry => !entry.audioApproved).length,
    boardApproved: entries.filter(entry => entry.support).length,
    boardDraft: entries.length - entries.filter(entry => entry.support).length - missing.length,
    boardMissing: missing.length,
    missing: missing.slice(0, 12).map(entry => ({ clip: entry.id, hash: entry.narrationHash })),
  } as const;
}


async function missingAudioDetails(entries:Entries,signal:AbortSignal) {
  const missing=entries.filter(entry=>!entry.audioApproved);
  // A bounded evidence list reports its coverage explicitly. Truncated version
  // history fails closed before any clip is marked ready for generation.
  const selected=missing.slice(0,20);
  if (!selected.length) return {total:0,clips:[]};
  const {data,error}=await audioDb().from("lesson_mp3_versions")
    .select("id,clip_id,status,script_hash,script_text,storage_path,bytes,audio_deleted_at")
    .in("clip_id",selected.map(entry=>entry.id))
    .order("id").limit(500).abortSignal(signal);
  if(error || !data || data.length>=500) throw Error("Academy audio version evidence unavailable");
  return {total:missing.length,clips:selected.map(entry=>{
    const versions=data.filter(version=>version.clip_id===entry.id);
    const stored=versions.filter(version=>version.storage_path && version.bytes>0 && !version.audio_deleted_at);
    const exact=stored.filter(version=>version.script_text===entry.text);
    const pending=exact.find(version=>version.status==="pending");
    const approved=exact.find(version=>version.status==="approved");
    const active=versions.find(version=>["queued","generating","pending"].includes(version.status));
    const retained=stored.find(version=>!version.script_text || createHash("sha256").update(version.script_text).digest("hex")===entry.narrationHash);
    const version=pending ?? approved ?? active ?? retained;
    const status=pending?"review":approved?"check-approval":active?"in-progress":retained?"check-version":"generate";
    return {clip:entry.id,narration:entry.text,narrationHash:entry.narrationHash,status,source:entry.audioSource,
      version:version?{id:version.id,status:version.status,scriptHash:version.script_hash}:null};
  })};
}
