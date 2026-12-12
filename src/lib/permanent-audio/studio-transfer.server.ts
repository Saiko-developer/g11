import { createHash } from "node:crypto";
import { z } from "zod";
import { bridgeBody, studioAuthorized } from "../academy-bridge.server";
import { pilotEndpoint, pilotReply } from "../classroom/whiteboard-pilot-config.server";
import { findAudioClip } from "./catalog.server";
import { audioDb, version } from "./store.server";
import { importLessonMp3 } from "./import.server";

const clipId = z.string().regex(/^[a-zA-Z0-9:_.-]{1,150}$/);
const hash = (text: string) => createHash("sha256").update(text).digest("hex");

async function identity(id: string) {
  const clip = await findAudioClip(id);
  if (!clip) return null;
  const {data, error} = await audioDb().from("lesson_mp3_catalog")
    .select("script_hash,script_version,script_draft,approved_version,removed_from_lesson")
    .eq("id",id).maybeSingle();
  if (error) throw Error("Catalog unavailable");
  if (!data || data.removed_from_lesson || data.script_draft ||
      data.script_hash !== clip.script_hash || data.script_version !== clip.script_version) return null;
  const approved = data.approved_version ? await version(data.approved_version) : null;
  return {
    clip:id, grade:clip.grade, unit:clip.unit, section:clip.section,
    lessonId:clip.lesson_id, segmentId:clip.segment_id, order:clip.segment_order,
    scriptHash:clip.script_hash, scriptVersion:clip.script_version,
    narration:clip.text, narrationHash:hash(clip.text),
    approvedVersion: approved?.status === "approved" ? approved.id : null,
  };
}

export async function academyAudioSource(request: Request) {
  if (!studioAuthorized(request)) return pilotReply({error:"Unauthorized"},401);
  if (request.method !== "POST") return pilotReply({error:"Method unavailable"},405);
  const body = z.object({clip:clipId}).strict().safeParse(await bridgeBody(request,4096).catch(()=>null));
  if (!body.success) return pilotReply({error:"Invalid clip"},400);
  try {
    const source=await identity(body.data.clip);
    return source ? pilotReply(source) : pilotReply({error:"Current registered narration unavailable"},409);
  } catch { return pilotReply({error:"Academy audio source unavailable"},503); }
}

export async function importApprovedStudioAudio(request: Request, id: string | null, owner: string) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return pilotReply({error:"Forbidden"},403);
  if (!clipId.safeParse(id).success) return pilotReply({error:"Invalid clip"},400);
  const body=z.object({confirmed:z.literal(true)}).strict().safeParse(await bridgeBody(request,4096).catch(()=>null));
  if (!body.success) return pilotReply({error:"Confirm transfer for Academy review"},400);
  try {
    const source=await identity(id!);
    if (!source || source.approvedVersion) return pilotReply({error:"Clip already approved or current script unavailable"},409);
    const {grade,unit,section,clip,lessonId,scriptHash,scriptVersion,narrationHash}=source;
    const endpoint=pilotEndpoint(process.env.OWL_WHITEBOARD_PILOT_STUDIO_ORIGIN,"/api/academy-bridge/approved-audio");
    const token=process.env.OWL_WHITEBOARD_PILOT_READ_TOKEN;
    if (process.env.OWL_ACADEMY_BRIDGE!=="true" || !endpoint || !token || !/^[A-Za-z0-9_-]{43,128}$/.test(token))
      return pilotReply({error:"Studio audio bridge unavailable"},503);
    const remote=await fetch(endpoint,{
      method:"POST",redirect:"error",cache:"no-store",
      headers:{authorization:"Bearer "+token,"content-type":"application/json"},
      body:JSON.stringify({grade,unit,section,clip,lessonId,scriptHash,scriptVersion,narrationHash}),
      signal:AbortSignal.any([request.signal,AbortSignal.timeout(20000)]),
    });
    if (!remote.ok || remote.headers.get("content-type")!=="audio/mpeg" || !remote.body){
      await remote.body?.cancel();
      return pilotReply({error:"Matching approved Studio MP3 unavailable"},remote.status===404||remote.status===409?409:503);
    }
    // Reuse Academy's locked script comparison, MP3 validation and pending-version workflow.
    const upload=new Request(request.url,{
      method:"POST",body:remote.body,duplex:"half",
      headers:{"content-type":"audio/mpeg","x-audio-script-reviewed":narrationHash},
    } as RequestInit);
    return await importLessonMp3(upload,clip,owner);
  } catch {return pilotReply({error:"Studio audio transfer could not be completed"},503);}
}
